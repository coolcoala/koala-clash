import { is } from '@electron-toolkit/utils'
import { app, BrowserWindow, dialog, ipcMain, Menu, Notification, shell } from 'electron'
import windowStateKeeper from 'electron-window-state'
import { appendFile } from 'fs/promises'
import { join } from 'path'
import icon from '../../build/icon.png?asset'
import { getAppConfig } from './config/app'
import { addProfileItem } from './config/profile'
import { quitWithoutCore, stopCore, parkForStatus } from './core/manager'
import { setMihomoConnectionsWanted } from './core/mihomoApi'
import { createApplicationMenu } from './resolve/menu'
import { triggerSysProxy } from './sys/sysproxy'
import { debounce } from './utils/debounce'
import { logPath } from './utils/dirs'
import { decodeHeaderText } from './utils/headers'
import { t, getLanguage } from './utils/i18n'
import { canUseStatus, startStatusHelper } from './statusHelper'
import { getProfileConfig } from './config/profileStore'
import { loadWithRecovery } from './utils/windowRecovery'
import { mainWindow, setMainWindow, setNotQuitDialog, showError } from './windowState'

let quitTimeout: NodeJS.Timeout | null = null
let creating: Promise<BrowserWindow> | undefined

export function cancelLightweightMode(): void {
  if (quitTimeout) {
    clearTimeout(quitTimeout)
    quitTimeout = null
  }
}

// A reloaded window looks like the app loading again, so the log is the only trace of why
function logWindowEvent(message: string): void {
  appendFile(logPath(), `[Window]: ${new Date().toISOString()} ${message}\n`).catch(() => {})
}

let pendingDeepLink: string | null = null
let windowShown = false
// Set while the main window has not been shown yet: call it right before showing the window
let restoreMainWindowState: (() => void) | null = null

export function queueDeepLink(url: string): void {
  pendingDeepLink = url
}

// A hidden editor may still contain unsaved work. Silence or a renderer crash
// means we keep its window, rather than guessing whether it is safe to discard.
function canSuspend(win: BrowserWindow): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = 'can-suspend-result'
    const finish = (allowed: boolean): void => {
      clearTimeout(timer)
      ipcMain.off(channel, receive)
      resolve(allowed)
    }
    const receive = (event: Electron.IpcMainEvent, allowed: boolean): void => {
      if (event.sender === win.webContents) finish(allowed === true)
    }
    const timer = setTimeout(() => finish(false), 1500)
    ipcMain.on(channel, receive)
    win.webContents.send('can-suspend')
  })
}

async function scheduleLightweightMode(win: BrowserWindow): Promise<void> {
  const {
    autoLightweight = false,
    autoLightweightDelay = 60,
    autoLightweightMode = 'core'
  } = await getAppConfig()

  if (!autoLightweight || win !== mainWindow || win.isDestroyed() || win.isVisible()) return

  cancelLightweightMode()

  const enterLightweightMode = async (): Promise<void> => {
    quitTimeout = null
    if (win !== mainWindow || win.isDestroyed() || win.isVisible()) return
    if (autoLightweightMode === 'core') {
      await quitWithoutCore()
    } else {
      if (autoLightweightMode === 'status') {
        const hidden = (): boolean => win === mainWindow && !win.isDestroyed() && !win.isVisible()
        if (!(await canSuspend(win)) || !hidden()) return
        const config = await getAppConfig()
        if (canUseStatus(config, await getProfileConfig()) && hidden()) {
          const helper = await startStatusHelper(getLanguage())
          if (helper) {
            if (hidden() && (await parkForStatus(hidden).catch(() => false))) {
              app.exit()
              return
            }
            helper.cancel()
          }
        }
        if (!hidden()) return
      }
      win.destroy()
      if (process.platform === 'darwin' && app.dock) {
        app.dock.hide()
      }
    }
  }

  const delay =
    autoLightweightMode === 'status' ? Math.max(5, autoLightweightDelay) : autoLightweightDelay
  quitTimeout = setTimeout(() => {
    void enterLightweightMode().catch(() => logWindowEvent('Could not enter lightweight mode'))
  }, delay * 1000)
}

export function showWindow(): number {
  if (mainWindow) {
    cancelLightweightMode()
    if (mainWindow.isMinimized()) {
      mainWindow.restore()
    } else if (!mainWindow.isVisible()) {
      restoreMainWindowState?.()
      mainWindow.show()
    }
    mainWindow.focusOnWebView()
    mainWindow.setAlwaysOnTop(true, 'pop-up-menu')
    mainWindow.focus()
    mainWindow.setAlwaysOnTop(false)

    if (!mainWindow.isMinimized()) {
      return 100
    }
  }
  return 500
}

export async function handleDeepLink(url: string): Promise<void> {
  if (
    !url.startsWith('clash://') &&
    !url.startsWith('mihomo://') &&
    !url.startsWith('koala-clash://')
  )
    return

  const urlObj = new URL(url)
  switch (urlObj.host) {
    case 'install-config': {
      try {
        const profileUrl = urlObj.searchParams.get('url')
        const profileName = urlObj.searchParams.get('name')
        if (!profileUrl) {
          throw new Error(t('error.missingUrlParam'))
        }

        const confirmed = await showProfileInstallConfirm(profileUrl, profileName)

        if (confirmed) {
          await addProfileItem({
            type: 'remote',
            name: profileName ?? undefined,
            url: profileUrl
          })
          mainWindow?.webContents.send('profileConfigUpdated')
          new Notification({ title: t('notification.profileImportSuccess') }).show()
        }
      } catch (e) {
        const hwidLimitMatch = `${e}`.match(/HWID_LIMIT:(.*)/)
        if (hwidLimitMatch && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('show-hwid-limit-error', hwidLimitMatch[1].trim())
          return
        }
        showError(t('dialog.profileImportFailed'), `${url}\n${e}`)
      }
      break
    }
  }
}

async function showProfileInstallConfirm(url: string, name?: string | null): Promise<boolean> {
  if (!mainWindow) {
    await createWindow()
  }
  let extractedName = name

  if (!extractedName) {
    try {
      const axios = (await import('axios')).default
      const response = await axios.head(url, {
        timeout: 5000
      })

      if (response.headers['profile-title']) {
        extractedName = decodeHeaderText(response.headers['profile-title'])
      } else {
        if (response.headers['content-disposition']) {
          extractedName = parseFilename(response.headers['content-disposition'])
        }
      }
    } catch (error) {
      // ignore
    }
  }

  return new Promise((resolve) => {
    const delay = showWindow()
    setTimeout(() => {
      mainWindow?.webContents.send('show-profile-install-confirm', {
        url,
        name: extractedName || name
      })
      const handleConfirm = (_event: Electron.IpcMainEvent, confirmed: boolean): void => {
        ipcMain.off('profile-install-confirm-result', handleConfirm)
        resolve(confirmed)
      }
      ipcMain.once('profile-install-confirm-result', handleConfirm)
    }, delay)
  })
}

function parseFilename(str: string): string {
  if (str.match(/filename\*=.*''/)) {
    return decodeURIComponent(str.split(/filename\*=.*''/)[1])
  } else {
    const filename = str.split('filename=')[1]
    return filename?.replace(/"/g, '') || ''
  }
}

export function createWindow(appConfig?: AppConfig, initialLink?: string): Promise<BrowserWindow> {
  // A link received while initializing takes precedence over the command line.
  pendingDeepLink ??= initialLink ?? null
  if (mainWindow && !mainWindow.isDestroyed()) return Promise.resolve(mainWindow)
  creating ??= buildWindow(appConfig).finally(() => {
    creating = undefined
  })
  return creating
}

async function buildWindow(appConfig?: AppConfig): Promise<BrowserWindow> {
  const config = appConfig ?? (await getAppConfig())
  const { useWindowFrame = false } = config

  const [mainWindowState] = await Promise.all([
    Promise.resolve(
      windowStateKeeper({
        defaultWidth: 800,
        defaultHeight: 700,
        file: 'window-state.json'
      })
    ),
    process.platform === 'darwin'
      ? createApplicationMenu()
      : Promise.resolve(Menu.setApplicationMenu(null))
  ])
  const win = new BrowserWindow({
    minWidth: 800,
    minHeight: 600,
    width: mainWindowState.width,
    height: mainWindowState.height,
    x: mainWindowState.x,
    y: mainWindowState.y,
    show: false,
    frame: useWindowFrame,
    fullscreenable: false,
    titleBarStyle: useWindowFrame ? 'default' : 'hidden',
    titleBarOverlay: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon: icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      spellcheck: false,
      sandbox: false
    }
  })
  // manage() maximizes the window if it was saved maximized, and maximize() also shows a hidden
  // window, which defeats silent start: the state is restored and tracked from the first show
  setMainWindow(win)
  let windowStateRestored = false
  restoreMainWindowState = (): void => {
    restoreMainWindowState = null
    windowStateRestored = true
    mainWindowState.manage(win)
  }
  if (process.platform === 'darwin' && !useWindowFrame) {
    win.setWindowButtonVisibility(false)
  }
  win.on('maximize', () => {
    win.webContents.send('window-maximized')
  })
  win.on('ready-to-show', async () => {
    const { silentStart = false } = await getAppConfig()
    if (mainWindow !== win || win.isDestroyed()) return
    if (!silentStart) {
      cancelLightweightMode()
      windowShown = true
      restoreMainWindowState?.()
      win.show()
      win.focusOnWebView()
    } else {
      await scheduleLightweightMode(win)
    }
  })

  win.on('focus', () => {
    if (win.isDestroyed()) return
    try {
      win.webContents.invalidate()
    } catch {
      // ignore
    }
  })

  win.on('show', () => {
    if (win.isDestroyed()) return
    try {
      win.webContents.invalidate()
    } catch {
      // ignore
    }
  })

  win.webContents.once('did-finish-load', () => {
    if (pendingDeepLink) {
      const url = pendingDeepLink
      pendingDeepLink = null
      setTimeout(() => {
        handleDeepLink(url)
      }, 500)
    }
  })

  // saveState writes the file synchronously, and move fires continuously while dragging
  const saveWindowState = debounce((): void => {
    // Until the first show the file still holds the state to restore, maximized or not
    if (!windowStateRestored) return
    if (mainWindow === win && !win.isDestroyed()) mainWindowState.saveState(win)
  }, 500)

  win.on('close', async (event) => {
    event.preventDefault()
    saveWindowState.flush()
    win.hide()
    if (windowShown) {
      await scheduleLightweightMode(win)
    }
  })

  win.on('closed', () => {
    saveWindowState.cancel()
    if (mainWindow !== win) return
    cancelLightweightMode()
    setMainWindow(null)
    windowShown = false
    restoreMainWindowState = null
    // A destroyed page never gets to unsubscribe, and a new window starts on the home page
    setMihomoConnectionsWanted(false).catch(() => {})
  })

  win.on('resized', saveWindowState)

  win.on('unmaximize', () => {
    saveWindowState()
    win.webContents.send('window-unmaximized')
  })

  win.on('move', saveWindowState)

  win.on('session-end', async () => {
    triggerSysProxy(false, false)
    await stopCore()
  })

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })
  const devUrl = is.dev && process.env['ELECTRON_RENDERER_URL']
  loadWithRecovery(
    win.webContents,
    () => (devUrl ? win.loadURL(devUrl) : win.loadFile(join(__dirname, '../renderer/index.html'))),
    logWindowEvent,
    async (reason) => {
      const { response } = await dialog.showMessageBox({
        type: 'error',
        message: t('dialog.appInitFailed'),
        detail: reason,
        buttons: [t('menu.reload'), t('menu.quitApp')],
        cancelId: 1
      })
      if (win.isDestroyed()) return false
      if (response === 0) return true
      setNotQuitDialog()
      app.quit()
      return false
    }
  )
  return win
}

export async function triggerMainWindow(): Promise<void> {
  if (mainWindow && mainWindow.isVisible()) {
    closeMainWindow()
  } else {
    await showMainWindow()
  }
}

export async function showMainWindow(): Promise<void> {
  cancelLightweightMode()
  if (process.platform === 'darwin' && app.dock) {
    const { useDockIcon = true } = await getAppConfig()
    if (!useDockIcon) {
      app.dock.hide()
    }
  }
  const win = mainWindow ?? (await createWindow())
  if (win !== mainWindow || win.isDestroyed()) return
  windowShown = true
  restoreMainWindowState?.()
  win.show()
  win.focusOnWebView()
}

export function closeMainWindow(): void {
  mainWindow?.close()
}
