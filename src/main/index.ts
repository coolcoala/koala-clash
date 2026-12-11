import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { registerIpcMainHandlers } from './utils/ipc'
import windowStateKeeper from 'electron-window-state'
import { app, BrowserWindow, dialog, ipcMain, Menu, Notification, powerMonitor, shell } from 'electron'
import { addProfileItem, getAppConfig, patchControledMihomoConfig } from './config'
import { quitWithoutCore, startCore, stopCore } from './core/manager'
import { setMihomoConnectionsWanted } from './core/mihomoApi'
import { debounce } from './utils/debounce'
import { reportCoreError } from './core/status'
import { triggerSysProxy } from './sys/sysproxy'
// the app icon; resources/icon.png is the tray's "connected" icon
import icon from '../../build/icon.png?asset'
import { createTray } from './resolve/tray'
import { createApplicationMenu } from './resolve/menu'
import { init } from './utils/init'
import path, { join } from 'path'
import { initShortcut } from './resolve/shortcut'
import { execSync, spawn } from 'child_process'
import { createElevateTaskSync, elevateTaskRunsThisAppSync, syncTaskLauncherSync } from './sys/misc'
import { syncAutoRun } from './sys/autoRun'
import { prepareService } from './service/setup'
import { initProfileUpdater } from './core/profileUpdater'
import { existsSync, writeFileSync } from 'fs'
import { appendFile } from 'fs/promises'
import { exePath, isPortable, logPath, taskDir } from './utils/dirs'
import { getAppConfigSync } from './config/app'
import { declineElevation, ELEVATION_DECLINED_ARG } from './utils/elevation'
import { t } from './utils/i18n'
import { decodeHeaderText } from './utils/headers'


let quitTimeout: NodeJS.Timeout | null = null
export let mainWindow: BrowserWindow | null = null
export let needsFirstRunAdmin = false

export function setNeedsFirstRunAdmin(value: boolean): void {
  needsFirstRunAdmin = value
}

/**
 * Show error to the user via renderer toast notification.
 * Falls back to system dialog if the window is not available.
 */
export function showError(title: string, message: string): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('showError', title, message)
  } else {
    dialog.showErrorBox(title, message)
  }
}
// A reloaded window looks like the app loading again, so the log is the only trace of why
function logWindowEvent(message: string): void {
  appendFile(logPath(), `[Window]: ${new Date().toISOString()} ${message}\n`).catch(() => {})
}

let pendingDeepLink: string | null = null
let isCreatingWindow = false
let windowShown = false
// Set while the main window has not been shown yet: call it right before showing the window
let restoreMainWindowState: (() => void) | null = null
let createWindowPromiseResolve: (() => void) | null = null
let createWindowPromise: Promise<void> | null = null

async function scheduleLightweightMode(): Promise<void> {
  const {
    autoLightweight = false,
    autoLightweightDelay = 60,
    autoLightweightMode = 'core'
  } = await getAppConfig()

  if (!autoLightweight) return

  if (quitTimeout) {
    clearTimeout(quitTimeout)
  }

  const enterLightweightMode = async (): Promise<void> => {
    if (autoLightweightMode === 'core') {
      await quitWithoutCore()
    } else if (autoLightweightMode === 'tray') {
      if (mainWindow && !mainWindow.isVisible()) {
        mainWindow.destroy()
        if (process.platform === 'darwin' && app.dock) {
          app.dock.hide()
        }
      }
    }
  }

  quitTimeout = setTimeout(enterLightweightMode, autoLightweightDelay * 1000)
}

const syncConfig = getAppConfigSync()

// Set when the previous instance relaunched us after the user dismissed the UAC prompt:
// the refusal is not in the config yet, so honour it from the command line for this run.
const elevationDeclinedByArg = process.argv.includes(ELEVATION_DECLINED_ARG)

// The logon task runs the launcher in every permission mode, not only when the elevation task
// is set up below
if (process.platform === 'win32' && !is.dev) {
  try {
    syncTaskLauncherSync()
  } catch {
    // The launcher that started us may not have exited yet; the next start copies it
  }
}

// The migration that moves installed Windows builds to the service runs later, in init()
const serviceMode =
  syncConfig.corePermissionMode === 'service' ||
  (process.platform === 'win32' && !isPortable() && syncConfig.serviceModeMigrated === undefined)

if (
  process.platform === 'win32' &&
  !is.dev &&
  !process.argv.includes('noadmin') &&
  !elevationDeclinedByArg &&
  !syncConfig.elevationDeclined &&
  !serviceMode
) {
  try {
    createElevateTaskSync()
  } catch (createError) {
    try {
      if (process.argv.slice(1).length > 0) {
        writeFileSync(path.join(taskDir(), 'param.txt'), process.argv.slice(1).join(' '))
      } else {
        writeFileSync(path.join(taskDir(), 'param.txt'), 'empty')
      }
      if (!existsSync(path.join(taskDir(), 'koala-clash-run.exe'))) {
        throw new Error('koala-clash-run.exe not found', { cause: createError })
      } else if (!elevateTaskRunsThisAppSync()) {
        throw new Error('koala-clash-run starts another copy of the app', { cause: createError })
      } else {
        execSync('%SystemRoot%\\System32\\schtasks.exe /run /tn koala-clash-run')
      }
      app.exit()
    } catch {
      // First launch without admin — continue startup and show UI notification
      needsFirstRunAdmin = true
    }
  }
}

if (process.platform === 'win32' && is.dev) {
  patchControledMihomoConfig({ tun: { enable: false } })
}

const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
}

export function customRelaunch(): void {
  const script = `while kill -0 ${process.pid} 2>/dev/null; do
  sleep 0.1
done
${process.argv.join(' ')} & disown
exit
`
  spawn('sh', ['-c', `"${script}"`], {
    shell: true,
    detached: true,
    stdio: 'ignore'
  })
}

if (process.platform === 'linux') {
  app.relaunch = customRelaunch
}

if (process.platform === 'win32' && !exePath().startsWith('C')) {
  // https://github.com/electron/electron/issues/43278
  // https://github.com/electron/electron/issues/36698
  app.commandLine.appendSwitch('in-process-gpu')
}

const initPromise = init()

if (syncConfig.disableGPU) {
  app.disableHardwareAcceleration()
}

function getDeepLinkFromArgs(argv: string[]): string | undefined {
  return argv.find(
    (arg) =>
      arg.startsWith('clash://') || arg.startsWith('mihomo://') || arg.startsWith('koala-clash://')
  )
}

app.on('second-instance', async (_event, commandline) => {
  showMainWindow()
  const url = getDeepLinkFromArgs(commandline)
  if (url) {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
      await handleDeepLink(url)
    } else {
      pendingDeepLink = url
    }
  }
})

app.on('open-url', async (_event, url) => {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
    await showMainWindow()
    await handleDeepLink(url)
  } else {
    pendingDeepLink = url
  }
})

let isQuitting = false,
  notQuitDialog = false

let lastQuitAttempt = 0

export function setNotQuitDialog(): void {
  notQuitDialog = true
}

function showWindow(): number {
  if (mainWindow) {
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

// A quit asked for again while the dialog is still open waits for the same answer, instead of
// adding one more listener per attempt
let quitConfirmPending: Promise<boolean> | null = null

function showQuitConfirmDialog(): Promise<boolean> {
  if (quitConfirmPending) {
    showWindow()
    return quitConfirmPending
  }
  quitConfirmPending = new Promise<boolean>((resolve) => {
    if (!mainWindow) {
      resolve(true)
      return
    }

    const delay = showWindow()
    setTimeout(() => {
      mainWindow?.webContents.send('show-quit-confirm')
      ipcMain.once('quit-confirm-result', (_event: Electron.IpcMainEvent, confirmed: boolean) => {
        resolve(confirmed)
      })
    }, delay)
  }).finally(() => {
    quitConfirmPending = null
  })
  return quitConfirmPending
}

app.on('window-all-closed', () => {
  // Don't quit app when all windows are closed
})

app.on('before-quit', async (e) => {
  if (!isQuitting && !notQuitDialog) {
    e.preventDefault()

    const now = Date.now()
    if (now - lastQuitAttempt < 500) {
      isQuitting = true
      if (quitTimeout) {
        clearTimeout(quitTimeout)
        quitTimeout = null
      }
      triggerSysProxy(false, false)
      await stopCore()
      app.exit()
      return
    }
    lastQuitAttempt = now

    const confirmed = await showQuitConfirmDialog()

    if (confirmed) {
      isQuitting = true
      if (quitTimeout) {
        clearTimeout(quitTimeout)
        quitTimeout = null
      }
      triggerSysProxy(false, false)
      await stopCore()
      app.exit()
    }
  } else if (notQuitDialog) {
    isQuitting = true
    if (quitTimeout) {
      clearTimeout(quitTimeout)
      quitTimeout = null
    }
    triggerSysProxy(false, false)
    await stopCore()
    app.exit()
  }
})

powerMonitor.on('shutdown', async () => {
  if (quitTimeout) {
    clearTimeout(quitTimeout)
    quitTimeout = null
  }
  triggerSysProxy(false, false)
  await stopCore()
  app.exit()
})

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(async () => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('koala-clash.app')
  try {
    await initPromise
  } catch (e) {
    dialog.showErrorBox(t('dialog.appInitFailed'), `${e}`)
    app.quit()
  }

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })
  const appConfig = await getAppConfig()
  if (elevationDeclinedByArg && !appConfig.elevationDeclined) {
    await declineElevation()
  }
  const { disableTray = false } = appConfig
  registerIpcMainHandlers()
  if (!(await prepareService())) {
    app.exit()
    return
  }
  syncAutoRun().catch(() => {})

  // Check process.argv for deep link URL (cold start on Windows/Linux)
  if (!pendingDeepLink) {
    const deepLinkArg = getDeepLinkFromArgs(process.argv)
    if (deepLinkArg) {
      pendingDeepLink = deepLinkArg
    }
  }

  if (process.platform === 'win32') {
    try {
      writeFileSync(path.join(taskDir(), 'param.txt'), 'empty')
    } catch {
      // ignore
    }
  }

  const createWindowPromise = createWindow(appConfig)

  let coreStarted = false

  const coreStartPromise = (async (): Promise<void> => {
    try {
      const [startPromise] = await startCore()
      startPromise
        .catch((e) => {
          // TUN failing to start leaves the core running, so nothing else reports it
          showError(t('tray.coreStartError'), `${e}`)
        })
        .then(async () => {
          await initProfileUpdater()
        })
      coreStarted = true
    } catch (e) {
      // Kept as state rather than sent as an event: the renderer may not be listening yet
      reportCoreError(e)
    }
  })()

  await createWindowPromise

  const uiTasks: Promise<void>[] = [initShortcut()]

  if (!disableTray) {
    uiTasks.push(createTray())
  }

  await Promise.all(uiTasks)

  await Promise.all([coreStartPromise])

  if (coreStarted) {
    mainWindow?.webContents.send('core-started')
  }

  if (needsFirstRunAdmin) {
    mainWindow?.webContents.send('needs-admin-setup')
  }

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    showMainWindow()
  })
})

async function handleDeepLink(url: string): Promise<void> {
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

export async function createWindow(appConfig?: AppConfig): Promise<void> {
  if (isCreatingWindow) {
    if (createWindowPromise) {
      await createWindowPromise
    }
    return
  }
  isCreatingWindow = true
  createWindowPromise = new Promise<void>((resolve) => {
    createWindowPromiseResolve = resolve
  })
  try {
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
    mainWindow = new BrowserWindow({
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
    const win = mainWindow
    let windowStateRestored = false
    restoreMainWindowState = (): void => {
      restoreMainWindowState = null
      windowStateRestored = true
      mainWindowState.manage(win)
    }
    if (process.platform === 'darwin' && !useWindowFrame) {
      mainWindow.setWindowButtonVisibility(false)
    }
    mainWindow.on('maximize', () => {
      mainWindow?.webContents.send('window-maximized')
    })
    mainWindow.on('ready-to-show', async () => {
      const { silentStart = false } = await getAppConfig()
      if (!silentStart) {
        if (quitTimeout) {
          clearTimeout(quitTimeout)
        }
        windowShown = true
        restoreMainWindowState?.()
        mainWindow?.show()
        mainWindow?.focusOnWebView()
      } else {
        await scheduleLightweightMode()
      }
    })
    mainWindow.webContents.on('did-fail-load', () => {
      mainWindow?.webContents.reload()
    })

    mainWindow.webContents.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit') return
      logWindowEvent(`renderer gone (${details.reason}, exit code ${details.exitCode}), reloading`)
      if (!mainWindow || mainWindow.isDestroyed()) return
      try {
        mainWindow.webContents.reload()
      } catch {
        // ignore
      }
    })

    mainWindow.webContents.on('unresponsive', () => {
      logWindowEvent('renderer unresponsive, crashing and reloading it')
      if (!mainWindow || mainWindow.isDestroyed()) return
      try {
        mainWindow.webContents.forcefullyCrashRenderer()
        mainWindow.webContents.reload()
      } catch {
        // ignore
      }
    })

    mainWindow.on('focus', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return
      try {
        mainWindow.webContents.invalidate()
      } catch {
        // ignore
      }
    })

    mainWindow.on('show', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return
      try {
        mainWindow.webContents.invalidate()
      } catch {
        // ignore
      }
    })

    mainWindow.webContents.once('did-finish-load', () => {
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
      if (mainWindow && !mainWindow.isDestroyed()) mainWindowState.saveState(mainWindow)
    }, 500)

    mainWindow.on('close', async (event) => {
      event.preventDefault()
      saveWindowState.flush()
      mainWindow?.hide()
      if (windowShown) {
        await scheduleLightweightMode()
      }
    })

    mainWindow.on('closed', () => {
      mainWindow = null
      restoreMainWindowState = null
      // A destroyed page never gets to unsubscribe, and a new window starts on the home page
      setMihomoConnectionsWanted(false).catch(() => {})
    })

    mainWindow.on('resized', saveWindowState)

    mainWindow.on('unmaximize', () => {
      saveWindowState()
      mainWindow?.webContents.send('window-unmaximized')
    })

    mainWindow.on('move', saveWindowState)

    mainWindow.on('session-end', async () => {
      triggerSysProxy(false, false)
      await stopCore()
    })

    mainWindow.webContents.setWindowOpenHandler((details) => {
      shell.openExternal(details.url)
      return { action: 'deny' }
    })
    // HMR for renderer base on electron-vite cli.
    // Load the remote URL for development or the local html file for production.
    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
      mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
    }
  } finally {
    isCreatingWindow = false
    if (createWindowPromiseResolve) {
      createWindowPromiseResolve()
      createWindowPromiseResolve = null
    }
    createWindowPromise = null
  }
}

export async function triggerMainWindow(): Promise<void> {
  if (mainWindow && mainWindow.isVisible()) {
    closeMainWindow()
  } else {
    await showMainWindow()
  }
}

export async function showMainWindow(): Promise<void> {
  if (quitTimeout) {
    clearTimeout(quitTimeout)
  }
  if (process.platform === 'darwin' && app.dock) {
    const { useDockIcon = true } = await getAppConfig()
    if (!useDockIcon) {
      app.dock.hide()
    }
  }
  if (mainWindow) {
    windowShown = true
    restoreMainWindowState?.()
    mainWindow.show()
    mainWindow.focusOnWebView()
  } else {
    await createWindow()
    if (mainWindow !== null) {
      windowShown = true
      restoreMainWindowState?.()
      ;(mainWindow as BrowserWindow).show()
      ;(mainWindow as BrowserWindow).focusOnWebView()
    }
  }
}

export function closeMainWindow(): void {
  if (mainWindow) {
    mainWindow.close()
  }
}
