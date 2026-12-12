import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyTheme } from '../src/main/resolve/theme'
import {
  createWindow,
  queueDeepLink,
  showMainWindow,
  triggerMainWindow
} from '../src/main/mainWindow'
import { mainWindow, setCustomTrayWindow, showError } from '../src/main/windowState'

const { config, manage, quit, stream, park, exit, helper } = vi.hoisted(() => ({
  config: vi.fn(),
  park: vi.fn(),
  exit: vi.fn(),
  helper: vi.fn(),
  manage: vi.fn(),
  quit: vi.fn(),
  stream: vi.fn(async () => {})
}))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  class Window extends EventEmitter {
    visible = false
    destroyed = false
    webContents = Object.assign(new EventEmitter(), {
      invalidate: vi.fn(),
      insertCSS: vi.fn(async () => 'theme-key'),
      removeInsertedCSS: vi.fn(async () => {}),
      isDestroyed: () => this.destroyed,
      setWindowOpenHandler: vi.fn(),
      send: vi.fn()
    })
    isDestroyed = () => this.destroyed
    isVisible = () => this.visible
    isMinimized = () => false
    loadFile = vi.fn(async () => {})
    setWindowButtonVisibility = vi.fn()
    setAlwaysOnTop = vi.fn()
    focusOnWebView = vi.fn()
    focus = vi.fn()
    show = () => {
      this.visible = true
    }
    close = () => this.emit('close', { preventDefault: vi.fn() })
    hide = () => {
      this.visible = false
    }
    destroy = () => {
      this.destroyed = true
      this.emit('closed')
      this.webContents.emit('destroyed')
    }
  }
  return {
    app: { exit },
    BrowserWindow: Window,
    dialog: { showErrorBox: vi.fn() },
    ipcMain: new EventEmitter(),
    Menu: { setApplicationMenu: vi.fn() }
  }
})
vi.mock('electron-window-state', () => ({ default: () => ({ manage }) }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: false } }))
vi.mock('../build/icon.png?asset', () => ({ default: 'icon' }))
vi.mock('../src/main/config/app', () => ({ getAppConfig: config }))
vi.mock('../src/main/config/profile', () => ({}))
vi.mock('../src/main/core/manager', () => ({ quitWithoutCore: quit, parkForStatus: park }))
vi.mock('../src/main/statusHelper', () => ({ canUseStatus: () => true, startStatusHelper: helper }))
vi.mock('../src/main/config/profileStore', () => ({
  getProfileConfig: async () => ({ items: [] })
}))
vi.mock('../src/main/core/mihomoApi', () => ({ setMihomoConnectionsWanted: stream }))
vi.mock('../src/main/resolve/menu', () => ({ createApplicationMenu: vi.fn() }))
vi.mock('../src/main/sys/sysproxy', () => ({}))
let themesPath: string
vi.mock('../src/main/utils/dirs', () => ({ themesDir: () => themesPath }))

beforeEach(() => {
  vi.useFakeTimers()
  config.mockResolvedValue({ silentStart: true })
})

afterEach(() => {
  mainWindow?.destroy()
  setCustomTrayWindow(null)
  vi.clearAllMocks()
  vi.useRealTimers()
})

it('shares in-flight creation and defers silent-start state restoration until the first show', async () => {
  const [win, other] = await Promise.all([createWindow(), createWindow()])
  expect(win).toBe(other)
  expect(mainWindow).toBe(win)
  win.emit('ready-to-show')
  await vi.advanceTimersByTimeAsync(0)
  expect(win.isVisible()).toBe(false)
  expect(manage).not.toHaveBeenCalled()
  await triggerMainWindow()
  expect(win.isVisible()).toBe(true)
  await triggerMainWindow()
  expect(win.isVisible()).toBe(false)
  await showMainWindow()
  expect(win.isVisible()).toBe(true)
  expect(manage).toHaveBeenCalledExactlyOnceWith(win)
})

it('routes notifications to the replacement window after lightweight mode destroys the first', async () => {
  config.mockResolvedValue({
    autoLightweight: true,
    autoLightweightDelay: 1,
    autoLightweightMode: 'tray'
  })
  const first = await createWindow()
  first.emit('ready-to-show')
  await vi.advanceTimersByTimeAsync(0)
  expect(first.isVisible()).toBe(true)
  first.close()
  await vi.advanceTimersByTimeAsync(1000)
  expect(first.isDestroyed()).toBe(true)
  expect(mainWindow).toBeNull()
  expect(stream).toHaveBeenCalledExactlyOnceWith(false)
  showError('Hidden', 'No window')
  expect(dialog.showErrorBox).toHaveBeenCalledExactlyOnceWith('Hidden', 'No window')
  await showMainWindow()
  const second = mainWindow
  expect(second).not.toBe(first)
  first.emit('closed')
  expect(mainWindow).toBe(second)
  showError('Visible', 'New window')
  expect(second?.webContents.send).toHaveBeenCalledWith('showError', 'Visible', 'New window')
  expect(first.webContents.send).not.toHaveBeenCalled()
})

it('does not quit a reopened window when its previous hide was waiting for settings', async () => {
  const win = await createWindow()
  await showMainWindow()
  const delayed = Promise.withResolvers<Partial<AppConfig>>()
  config.mockReturnValueOnce(delayed.promise)
  win.close()
  await showMainWindow()
  delayed.resolve({ autoLightweight: true, autoLightweightDelay: 1, autoLightweightMode: 'core' })
  await vi.advanceTimersByTimeAsync(2000)
  expect(quit).not.toHaveBeenCalled()
  expect(win.isVisible()).toBe(true)
})

it('keeps a queued deep link ahead of the command line and delivers it just once after loading', async () => {
  queueDeepLink('koala-clash://install-config?url=https://example.org/first&name=Queued')
  const win = await createWindow(
    undefined,
    'clash://install-config?url=https://example.org/second&name=CLI'
  )
  win.webContents.emit('did-finish-load')
  win.webContents.emit('did-finish-load')
  await vi.advanceTimersByTimeAsync(600)
  expect(win.webContents.send).toHaveBeenCalledExactlyOnceWith('show-profile-install-confirm', {
    url: 'https://example.org/first',
    name: 'Queued'
  })
  ipcMain.emit('profile-install-confirm-result', {}, false)
})

it('keeps inserted theme keys with their own windows when the tray is recreated', async () => {
  themesPath = await mkdtemp(join(tmpdir(), 'koala-themes-'))
  try {
    const css = 'body { color: red }'
    await writeFile(join(themesPath, 'theme.css'), css)
    const win = await createWindow()
    const tray = new BrowserWindow()
    setCustomTrayWindow(tray)
    await applyTheme('theme.css')
    expect(tray.webContents.insertCSS).toHaveBeenCalledExactlyOnceWith(css)
    tray.destroy()
    const next = new BrowserWindow()
    setCustomTrayWindow(next)
    await applyTheme('theme.css')
    expect(next.webContents.removeInsertedCSS).not.toHaveBeenCalled()
    expect(next.webContents.insertCSS).toHaveBeenCalledExactlyOnceWith(css)
    expect(win.webContents.removeInsertedCSS).toHaveBeenCalledExactlyOnceWith('theme-key')
    await applyTheme('default.css')
    expect(next.webContents.removeInsertedCSS).toHaveBeenCalledExactlyOnceWith('theme-key')
    expect(tray.webContents.removeInsertedCSS).not.toHaveBeenCalled()
  } finally {
    await rm(themesPath, { recursive: true, force: true })
  }
})

it('only releases Electron after the renderer and native helper both confirm the handoff', async () => {
  config.mockResolvedValue({
    autoLightweight: true,
    autoLightweightMode: 'status',
    autoLightweightDelay: 5
  })
  const win = await createWindow()
  await showMainWindow()
  const cancel = vi.fn()
  helper.mockResolvedValue({ cancel })
  park.mockResolvedValue(true)
  win.close()
  await vi.advanceTimersByTimeAsync(5000)
  ipcMain.emit('can-suspend-result', { sender: win.webContents }, false)
  await vi.advanceTimersByTimeAsync(1)
  expect(helper).not.toHaveBeenCalled()
  expect(win.isDestroyed()).toBe(false)
  await showMainWindow()
  win.close()
  await vi.advanceTimersByTimeAsync(5000)
  ipcMain.emit('can-suspend-result', { sender: win.webContents }, true)
  await vi.advanceTimersByTimeAsync(1)
  expect(park).toHaveBeenCalledOnce()
  expect(exit).toHaveBeenCalledOnce()
  expect(cancel).not.toHaveBeenCalled()
})
