import {
  changeCurrentProfile,
  getAppConfig,
  getControledMihomoConfig,
  getProfileConfig,
  patchAppConfig,
  patchControledMihomoConfig
} from '../config'
import icoIcon from '../../../resources/icon.ico?asset'
import icoIconOff from '../../../resources/icon_off.ico?asset'
import pngIcon from '../../../resources/icon.png?asset'
import pngIconOff from '../../../resources/icon_off.png?asset'
import macIconOn from '../../../resources/icon_on_mac.png?asset'
import macIconOff from '../../../resources/icon_off_mac.png?asset'
import {
  mihomoChangeProxy,
  mihomoCloseAllConnections,
  mihomoGroups,
  mihomoGroupDelay,
  patchMihomoConfig
} from '../core/mihomoApi'
import { mainWindow, setNotQuitDialog, showMainWindow, triggerMainWindow } from '..'
import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  screen,
  Tray
} from 'electron'
import { release } from 'os'
import { triggerSysProxy } from '../sys/sysproxy'
import { quitWithoutCore } from '../core/manager'
import { mihomoHotReloadConfig } from '../core/mihomoApi'
import { getMixedPort } from '../core/factory'
import { floatingWindow } from './floatingWindow'
import { is } from '@electron-toolkit/utils'
import { join } from 'path'
import { applyTheme } from './theme'
import { t } from '../utils/i18n'

export let tray: Tray | null = null
export let customTrayWindow: BrowserWindow | null = null

function formatDelayText(delay: number): string {
  if (delay === 0) {
    return 'Timeout'
  } else if (delay > 0) {
    return `${delay} ms`
  }
  return ''
}

function positionCustomTrayWindow(win: BrowserWindow): void {
  if (!tray) return
  const trayBounds = tray.getBounds()
  const { width: winW, height: winH } = win.getBounds()
  const display = screen.getDisplayNearestPoint({ x: trayBounds.x, y: trayBounds.y })
  const { x: dx, y: dy, width: dw, height: dh } = display.workArea
  let x = Math.round(trayBounds.x + trayBounds.width / 2 - winW / 2)
  let y =
    process.platform === 'darwin'
      ? Math.round(trayBounds.y + trayBounds.height + 6)
      : Math.round(trayBounds.y - winH - 6)
  x = Math.min(Math.max(x, dx), dx + dw - winW)
  y = Math.min(Math.max(y, dy), dy + dh - winH)
  win.setPosition(x, y, false)
}

function hideCustomTray(): void {
  if (customTrayWindow && !customTrayWindow.isDestroyed()) {
    customTrayWindow.hide()
  }
}

// Windows 11 rounds the corners of a frameless window itself and draws its border and shadow,
// so the menu there is an ordinary window; elsewhere the page draws the rounded panel on a
// transparent one
const systemRoundedCorners =
  process.platform === 'win32' && Number(release().split('.')[2] ?? 0) >= 22000

// The panel colour, --app-bg in traymenu.css: the opaque window shows it until the page is drawn
function customTrayBackgroundColor(): string {
  return nativeTheme.shouldUseDarkColors ? '#080f16' : '#c5d4f1'
}

// Windows shows a transparent window again with the frame it had when it was hidden, takes
// that away and only then draws the page, so the menu blinked on every opening
// (electron/electron#10069). On Windows 10 it opens fully transparent instead, until the page
// reports a new frame or the timer runs out.
const CUSTOM_TRAY_REVEAL_FALLBACK_MS = 250
let customTrayRevealTimer: NodeJS.Timeout | null = null

function hideCustomTrayUntilRepainted(win: BrowserWindow): void {
  win.setOpacity(0)
  if (customTrayRevealTimer) clearTimeout(customTrayRevealTimer)
  customTrayRevealTimer = setTimeout(revealCustomTray, CUSTOM_TRAY_REVEAL_FALLBACK_MS)
}

function revealCustomTray(): void {
  if (!customTrayRevealTimer) return
  clearTimeout(customTrayRevealTimer)
  customTrayRevealTimer = null
  if (customTrayWindow && !customTrayWindow.isDestroyed()) customTrayWindow.setOpacity(1)
}

// When the tray menu last lost focus, see the toggle check in showCustomTray
let customTrayBlurredAt = 0
// A tray icon click this soon after the menu hid on blur is the click that hid it
const TRAY_TOGGLE_WINDOW_MS = 400

async function showCustomTray(): Promise<void> {
  // A second click on the tray icon closes the menu. Where that click takes the focus (Windows),
  // the menu has already hidden itself on blur a moment ago and must not come back; where it
  // does not, the menu is still visible
  if (customTrayWindow && !customTrayWindow.isDestroyed()) {
    if (customTrayWindow.isVisible()) {
      hideCustomTray()
      return
    }
    if (Date.now() - customTrayBlurredAt < TRAY_TOGGLE_WINDOW_MS) return
  }

  const { useCustomTrayMenu = false, customTheme = 'default.css' } = await getAppConfig()
  if (!useCustomTrayMenu) {
    await updateTrayMenu()
    return
  }

  let created = false
  if (!customTrayWindow || customTrayWindow.isDestroyed()) {
    created = true
    customTrayWindow = new BrowserWindow({
      width: 380,
      height: 520,
      show: false,
      frame: false,
      transparent: !systemRoundedCorners,
      ...(systemRoundedCorners ? { backgroundColor: customTrayBackgroundColor() } : {}),
      resizable: false,
      movable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      fullscreenable: false,
      focusable: true,
      // Outside Windows 11 the page draws its own rounded, bordered panel; the system mask of a
      // frameless window has a larger radius on recent macOS and cut the border off at the corners
      roundedCorners: systemRoundedCorners,
      hasShadow: true,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        spellcheck: false,
        sandbox: false
      }
    })

    customTrayWindow.on('blur', () => {
      customTrayBlurredAt = Date.now()
      hideCustomTray()
    })
    customTrayWindow.on('close', () => {
      customTrayWindow = null
    })
    customTrayWindow.on('ready-to-show', () => {
      applyTheme(customTheme)
    })
    // Same as the main window: a window shown again may come back with nothing drawn in it
    customTrayWindow.on('show', () => {
      if (!customTrayWindow || customTrayWindow.isDestroyed()) return
      try {
        customTrayWindow.webContents.invalidate()
      } catch {
        // ignore
      }
    })

    // Tells the page to leave the corners and the border to the system
    const search = systemRoundedCorners ? '?systemCorners' : ''
    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      await customTrayWindow.loadURL(
        `${process.env['ELECTRON_RENDERER_URL']}/traymenu.html${search}`
      )
    } else {
      await customTrayWindow.loadFile(join(__dirname, '../renderer/traymenu.html'), { search })
    }
  }

  positionCustomTrayWindow(customTrayWindow)
  if (systemRoundedCorners) {
    // The theme may have changed since the window was made
    customTrayWindow.setBackgroundColor(customTrayBackgroundColor())
  } else if (process.platform === 'win32' && !created) {
    // A window that was never shown has no old frame to flash
    hideCustomTrayUntilRepainted(customTrayWindow)
  }
  customTrayWindow.show()
  customTrayWindow.focus()
}

async function handleTrayClick(): Promise<void> {
  const { useCustomTrayMenu = false } = await getAppConfig()
  if (useCustomTrayMenu) {
    await showCustomTray()
  } else {
    await updateTrayMenu()
  }
}

export const buildContextMenu = async (): Promise<Menu> => {
  const { mode, tun } = await getControledMihomoConfig()
  const {
    sysProxy,
    proxyMode = false,
    onlyActiveDevice = false,
    autoCloseConnection,
    proxyInTray = true,
    mainSwitchMode = 'tun',
    // useCustomTrayMenu = false,
    triggerSysProxyShortcut = '',
    showWindowShortcut = '',
    triggerTunShortcut = '',
    ruleModeShortcut = '',
    globalModeShortcut = '',
    quitWithoutCoreShortcut = '',
    restartAppShortcut = ''
  } = await getAppConfig()
  let groupsMenu: Electron.MenuItemConstructorOptions[] = []
  if (proxyInTray && process.platform !== 'linux') {
    try {
      const groups = await mihomoGroups()
      groupsMenu = groups.map((group) => {
        const currentProxy = group.all.find((proxy) => proxy.name === group.now)
        const delay = currentProxy?.history.length
          ? currentProxy.history[currentProxy.history.length - 1].delay
          : -1
        const displayDelay = formatDelayText(delay)

        return {
          id: group.name,
          label: group.name,
          sublabel: displayDelay,
          type: 'submenu',
          submenu: [
            {
              id: `${group.name}-test`,
              label: t('tray.retest'),
              type: 'normal',
              click: async (): Promise<void> => {
                try {
                  await mihomoGroupDelay(group.name, group.testUrl)
                  ipcMain.emit('updateTrayMenu')
                } catch (e) {
                  // ignore
                }
              }
            },
            { type: 'separator' },
            ...group.all.map((proxy) => {
              const proxyDelay = proxy.history.length
                ? proxy.history[proxy.history.length - 1].delay
                : -1
              const proxyDisplayDelay = formatDelayText(proxyDelay)
              return {
                id: proxy.name,
                label: proxy.name,
                sublabel: proxyDisplayDelay,
                type: 'radio' as const,
                checked: proxy.name === group.now,
                click: async (): Promise<void> => {
                  await mihomoChangeProxy(group.name, proxy.name)
                  if (autoCloseConnection) {
                    await mihomoCloseAllConnections()
                  }
                }
              }
            })
          ]
        }
      })
      groupsMenu.unshift({ type: 'separator' })
    } catch (e) {
      // ignore
      // 避免出错时无法创建托盘菜单
    }
  }
  const { current, items = [] } = await getProfileConfig()
  const currentProfile = items.find((i) => i.id === current)
  const globalModeAllowed = currentProfile?.globalMode !== false

  const contextMenu = [
    {
      id: 'show',
      accelerator: showWindowShortcut,
      label: t('tray.showWindow'),
      type: 'normal',
      click: (): void => {
        showMainWindow()
      }
    },
    { type: 'separator' },
    {
      type: 'normal',
      label: (mainSwitchMode === 'tun' ? (tun?.enable ?? false) : proxyMode)
        ? t('tray.disable')
        : t('tray.enable'),
      accelerator: mainSwitchMode === 'tun' ? triggerTunShortcut : triggerSysProxyShortcut,
      click: async (): Promise<void> => {
        const currentEnabled = mainSwitchMode === 'tun' ? (tun?.enable ?? false) : proxyMode
        const enable = !currentEnabled
        try {
          if (mainSwitchMode === 'tun') {
            await patchControledMihomoConfig({ tun: { enable } })
            mainWindow?.webContents.send('controledMihomoConfigUpdated')
            floatingWindow?.webContents.send('controledMihomoConfigUpdated')
          } else {
            if (enable) {
              await patchAppConfig({ proxyMode: true })
              await mihomoHotReloadConfig()
              if (sysProxy.enable) {
                await triggerSysProxy(true, onlyActiveDevice)
              }
            } else {
              if (sysProxy.enable) {
                await triggerSysProxy(false, onlyActiveDevice)
              }
              await patchAppConfig({ proxyMode: false })
              await mihomoHotReloadConfig()
            }
            mainWindow?.webContents.send('appConfigUpdated')
            floatingWindow?.webContents.send('appConfigUpdated')
          }
          await updateTrayIcon()
        } catch {
          // ignore
        } finally {
          ipcMain.emit('updateTrayMenu')
        }
      }
    },
    { type: 'separator' },
    ...(globalModeAllowed
      ? [
          {
            type: 'submenu' as const,
            label: t('tray.modeLabel', {
              mode:
                mode === 'rule'
                  ? t('tray.rule')
                  : mode === 'global'
                    ? t('tray.global')
                    : t('tray.direct')
            }),
            submenu: [
              {
                id: 'rule',
                label: t('tray.ruleMode'),
                accelerator: ruleModeShortcut,
                type: 'radio' as const,
                checked: mode === 'rule',
                click: async (): Promise<void> => {
                  await patchControledMihomoConfig({ mode: 'rule' })
                  await patchMihomoConfig({ mode: 'rule' })
                  mainWindow?.webContents.send('controledMihomoConfigUpdated')
                  mainWindow?.webContents.send('groupsUpdated')
                  ipcMain.emit('updateTrayMenu')
                }
              },
              {
                id: 'global',
                label: t('tray.globalMode'),
                accelerator: globalModeShortcut,
                type: 'radio' as const,
                checked: mode === 'global',
                click: async (): Promise<void> => {
                  await patchControledMihomoConfig({ mode: 'global' })
                  await patchMihomoConfig({ mode: 'global' })
                  mainWindow?.webContents.send('controledMihomoConfigUpdated')
                  mainWindow?.webContents.send('groupsUpdated')
                  ipcMain.emit('updateTrayMenu')
                }
              }
            ]
          }
        ]
      : []),
    ...groupsMenu,
    { type: 'separator' },
    {
      type: 'submenu',
      label: t('tray.subscriptionConfig'),
      submenu: items.map((item) => {
        return {
          type: 'radio',
          label: item.name,
          checked: item.id === current,
          click: async (): Promise<void> => {
            if (item.id === current) return
            await changeCurrentProfile(item.id)
            mainWindow?.webContents.send('profileConfigUpdated')
            ipcMain.emit('updateTrayMenu')
          }
        }
      })
    },
    { type: 'separator' },
    {
      id: 'quitWithoutCore',
      label: t('tray.quitKeepCore'),
      type: 'normal',
      accelerator: quitWithoutCoreShortcut,
      click: (): void => {
        setNotQuitDialog()
        quitWithoutCore()
      }
    },
    {
      id: 'restart',
      label: t('tray.restartApp'),
      type: 'normal',
      accelerator: restartAppShortcut,
      click: (): void => {
        setNotQuitDialog()
        app.relaunch()
        app.quit()
      }
    },
    {
      id: 'quit',
      label: t('tray.quitApp'),
      type: 'normal',
      accelerator: 'CommandOrControl+Q',
      click: (): void => {
        setNotQuitDialog()
        app.quit()
      }
    }
  ] as Electron.MenuItemConstructorOptions[]
  return Menu.buildFromTemplate(contextMenu)
}

export async function createTray(): Promise<void> {
  const { useDockIcon = true } = await getAppConfig()
  if (process.platform === 'linux') {
    tray = new Tray(pngIcon)
    const menu = await buildContextMenu()
    tray.setContextMenu(menu)
  }
  if (process.platform === 'darwin') {
    const icon = nativeImage.createFromPath(macIconOn).resize({ height: 16 })
    icon.setTemplateImage(true)
    tray = new Tray(icon)
  }
  if (process.platform === 'win32') {
    tray = new Tray(icoIcon)
  }
  tray?.setToolTip('Koala Clash')
  tray?.setIgnoreDoubleClickEvents(true)
  await updateTrayIcon()
  if (process.platform === 'darwin') {
    if (!useDockIcon && app.dock) {
      app.dock.hide()
    }
    tray?.addListener('right-click', async () => {
      await triggerMainWindow()
    })
    tray?.addListener('click', async () => {
      await handleTrayClick()
    })
  }
  if (process.platform === 'win32') {
    tray?.addListener('click', async () => {
      await triggerMainWindow()
    })
    tray?.addListener('right-click', async () => {
      await handleTrayClick()
    })
  }
  if (process.platform === 'linux') {
    tray?.addListener('click', async () => {
      await triggerMainWindow()
    })
  }
}

// Registered once here rather than in createTray: hiding and showing the tray icon destroys the
// tray and creates it again, and each pass used to add one more listener
if (process.platform === 'darwin') {
  ipcMain.on('trayIconUpdate', (_, png: string) => {
    const image = nativeImage.createFromDataURL(png).resize({ height: 16 })
    image.setTemplateImage(true)
    tray?.setImage(image)
  })
}
if (process.platform === 'linux') {
  ipcMain.on('updateTrayMenu', async () => {
    if (!tray) return
    await updateTrayMenu()
  })
}

async function updateTrayMenu(): Promise<void> {
  const menu = await buildContextMenu()
  tray?.popUpContextMenu(menu) // 弹出菜单
  if (process.platform === 'linux') {
    tray?.setContextMenu(menu)
  }
}

ipcMain.on('customTray:close', () => {
  hideCustomTray()
})

ipcMain.on('customTray:painted', () => {
  revealCustomTray()
})

export async function copyEnv(type: 'bash' | 'cmd' | 'powershell' | 'nushell'): Promise<void> {
  const mixedPort = await getMixedPort()
  const { sysProxy } = await getAppConfig()
  const { host, bypass = [] } = sysProxy
  switch (type) {
    case 'bash': {
      clipboard.writeText(
        `export https_proxy=http://${host || '127.0.0.1'}:${mixedPort} http_proxy=http://${host || '127.0.0.1'}:${mixedPort} all_proxy=http://${host || '127.0.0.1'}:${mixedPort} no_proxy=${bypass.join(',')}`
      )
      break
    }
    case 'cmd': {
      clipboard.writeText(
        `set http_proxy=http://${host || '127.0.0.1'}:${mixedPort}\r\nset https_proxy=http://${host || '127.0.0.1'}:${mixedPort}\r\nset no_proxy=${bypass.join(',')}`
      )
      break
    }
    case 'powershell': {
      clipboard.writeText(
        `$env:HTTP_PROXY="http://${host || '127.0.0.1'}:${mixedPort}"; $env:HTTPS_PROXY="http://${host || '127.0.0.1'}:${mixedPort}"; $env:no_proxy="${bypass.join(',')}"`
      )
      break
    }
    case 'nushell': {
      clipboard.writeText(
        `load-env {http_proxy:"http://${host || '127.0.0.1'}:${mixedPort}", https_proxy:"http://${host || '127.0.0.1'}:${mixedPort}", no_proxy:"${bypass.join(',')}"}`
      )
      break
    }
  }
}

export async function showTrayIcon(): Promise<void> {
  if (!tray) {
    await createTray()
  }
}

export async function closeTrayIcon(): Promise<void> {
  if (tray) {
    tray.destroy()
  }
  tray = null
  if (customTrayWindow) {
    customTrayWindow.destroy()
  }
  customTrayWindow = null
}

export async function updateTrayIcon(): Promise<void> {
  if (!tray) return
  const { proxyMode = false } = await getAppConfig()
  const { tun } = await getControledMihomoConfig()
  const proxyEnabled = proxyMode || (tun?.enable ?? false)

  try {
    if (process.platform === 'darwin') {
      const iconPath = proxyEnabled ? macIconOn : macIconOff
      const icon = nativeImage.createFromPath(iconPath).resize({ height: 16 })
      icon.setTemplateImage(true)
      tray.setImage(icon)
    } else if (process.platform === 'win32') {
      tray.setImage(proxyEnabled ? icoIcon : icoIconOff)
    } else {
      tray.setImage(proxyEnabled ? pngIcon : pngIconOff)
    }
  } catch {
    // ignore
  }
}

export function setDockVisible(visible: boolean): void {
  if (process.platform === 'darwin' && app.dock) {
    if (visible) {
      app.dock.show()
    } else {
      app.dock.hide()
    }
  }
}
