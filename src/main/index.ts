import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { registerIpcMainHandlers } from './utils/ipc'
import { app, dialog, ipcMain, powerMonitor } from 'electron'
import { getAppConfig, getAppConfigSync } from './config/app'
import { patchControledMihomoConfig } from './config/controledMihomo'
import { startCore, stopCore, quitFromStatus } from './core/manager'
import { reportCoreError } from './core/status'
import { triggerSysProxy } from './sys/sysproxy'
import { createTray } from './resolve/tray'
import { init } from './utils/init'
import path from 'path'
import { initShortcut } from './resolve/shortcut'
import { execSync, spawn } from 'child_process'
import { createElevateTaskSync, elevateTaskRunsThisAppSync, syncTaskLauncherSync } from './sys/misc'
import { syncAutoRun } from './sys/autoRun'
import { prepareService } from './service/setup'
import { initProfileUpdater } from './core/profileUpdater'
import { existsSync, writeFileSync } from 'fs'
import { exePath, isPortable, taskDir } from './utils/dirs'
import { declineElevation, ELEVATION_DECLINED_ARG } from './utils/elevation'
import { t } from './utils/i18n'
import {
  cancelLightweightMode,
  createWindow,
  handleDeepLink,
  queueDeepLink,
  showMainWindow,
  showWindow
} from './mainWindow'
import {
  mainWindow,
  needsFirstRunAdmin,
  notQuitDialog,
  setNeedsFirstRunAdmin,
  showError
} from './windowState'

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
      setNeedsFirstRunAdmin(true)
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
      queueDeepLink(url)
    }
  }
})

app.on('open-url', async (_event, url) => {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
    await showMainWindow()
    await handleDeepLink(url)
  } else {
    queueDeepLink(url)
  }
})

let isQuitting = false

let lastQuitAttempt = 0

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
      cancelLightweightMode()
      triggerSysProxy(false, false)
      await stopCore()
      app.exit()
      return
    }
    lastQuitAttempt = now

    const confirmed = await showQuitConfirmDialog()

    if (confirmed) {
      isQuitting = true
      cancelLightweightMode()
      triggerSysProxy(false, false)
      await stopCore()
      app.exit()
    }
  } else if (notQuitDialog) {
    isQuitting = true
    cancelLightweightMode()
    triggerSysProxy(false, false)
    await stopCore()
    app.exit()
  }
})

powerMonitor.on('shutdown', async () => {
  cancelLightweightMode()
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
    return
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
  if (process.platform === 'darwin' && process.argv.includes('--koala-wake-quit')) {
    await quitFromStatus()
    return
  }
  const { disableTray = false } = appConfig
  registerIpcMainHandlers()
  if (!(await prepareService())) {
    app.exit()
    return
  }
  syncAutoRun().catch(() => {})

  if (process.platform === 'win32') {
    try {
      writeFileSync(path.join(taskDir(), 'param.txt'), 'empty')
    } catch {
      // ignore
    }
  }

  const createWindowPromise = createWindow(appConfig, getDeepLinkFromArgs(process.argv))

  let coreStarted = false

  const coreStartPromise = (async (): Promise<void> => {
    try {
      const [startPromise] = await startCore()
      // A stop can cancel startup before the controller is ready.
      if (!startPromise) return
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
  if (process.argv.includes('--koala-wake')) await showMainWindow()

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
