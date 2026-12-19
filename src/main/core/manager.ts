import { ChildProcess, execFile, spawn } from 'child_process'
import {
  bundledCorePath,
  dataDir,
  hasCorePermission,
  installedCores,
  logPath,
  mihomoCorePath,
  mihomoIpcPath,
  mihomoProfileWorkDir,
  mihomoTestDir,
  mihomoWorkConfigPath,
  mihomoWorkDir
} from '../utils/dirs'
import { generateProfile } from './factory'
import { getRuntimeConfig, getRuntimeConfigStr } from './runtimeConfig'
import {
  configDigest,
  readStatusSession,
  removeStatusSession,
  saveStatusSession
} from './statusSession'
import { isStopping, stopChildProcess } from './childLifecycle'
import { getAppConfig, patchAppConfig } from '../config/app'
import { getProfileConfig } from '../config/profileStore'
import { getControledMihomoConfig, patchControledMihomoConfig } from '../config/controledMihomo'
import { recoverDNS, setPublicDNS } from '../sys/dns'
import { app, ipcMain, net, Notification } from 'electron'
import {
  startMihomoTraffic,
  startMihomoConnections,
  startMihomoLogs,
  stopMihomoConnections,
  stopMihomoTraffic,
  stopMihomoLogs,
  applyLogLevel,
  setControllerViaService,
  mihomoUpgrade
} from './mihomoApi'
import { lstat, readFile, rm, writeFile } from 'fs/promises'
import { promisify } from 'util'
import { mainWindow, showError } from '../windowState'
import path from 'path'
import os from 'os'
import { existsSync } from 'fs'
import { disableSysProxy, triggerSysProxy } from '../sys/sysproxy'
import { getAxios } from './mihomoApi'
import {
  serviceCoreEvents,
  startCore as startServiceCore,
  stopCore as stopServiceCoreRequest,
  getCoreStatus as getServiceCoreStatus,
  test as testService,
  isServiceConnectionError,
  isServiceUnavailableError,
  getInstalledCores as getServiceInstalledCores,
  updateCore as updateServiceCore,
  type ServiceCore,
  type ServiceCoreEvent
} from '../service/api'
import { serviceStatus } from '../service/manager'
import { t } from '../utils/i18n'
import { isOsascriptCancelled, isPkexecDismissed } from '../utils/elevation'
import { RotatingLog } from '../utils/logs'
import { CoreError, getCoreState, reportCoreError, setCoreStatus } from './status'
import { downloadAlphaCore } from './alphaCore'
import { defaultTunConfig } from '../utils/template'

const ctlParam = process.platform === 'win32' ? '-ext-ctl-pipe' : '-ext-ctl-unix'

// Shared by stdout, stderr and every restart, so one place tracks the size of the current file
const coreLog = new RotatingLog()

// Lines of core output attached to a crash report
const CORE_OUTPUT_TAIL = 20

// Spawn failures (ENOENT, EACCES, UNKNOWN...) mean the binary itself is gone or blocked
function isSpawnFailure(error: unknown): error is NodeJS.ErrnoException {
  const { code, syscall } = (error ?? {}) as NodeJS.ErrnoException
  return typeof code === 'string' && !!syscall?.startsWith('spawn')
}

class UserCancelledError extends Error {
  constructor(message = t('tray.userCancelled')) {
    super(message)
    this.name = 'UserCancelledError'
  }
}

// The password prompt of osascript on macOS or pkexec on Linux was dismissed
function isPromptDismissed(error: unknown): boolean {
  return process.platform === 'darwin' ? isOsascriptCancelled(error) : isPkexecDismissed(error)
}

let networkDetectionTimer: NodeJS.Timeout | null = null
let networkDownHandled = false

interface LocalCore {
  process: ChildProcess
  startup: Promise<unknown> | null
  cancelStart?: () => void
}

let child: LocalCore | undefined
let retry = 10

// The (re)start in flight, settled once its controller is up or the start has failed
let coreStarting: Promise<unknown> | null = null

// mihomo runs the post-up command once the whole config is applied: controller, listeners, TUN and
// every proxy and rule provider loaded, so the groups are complete. Its output is discarded, so it
// leaves a file behind instead. The file is named relative to the core's working directory: Go
// quotes the command for cmd.exe in a way cmd.exe does not read, so a quoted path with spaces never
// works on Windows. The command always exits 0, as a failing post-up stops the core.
const CORE_READY_FILE = 'core-ready'
const POST_UP_COMMAND =
  process.platform === 'win32'
    ? `type nul > ${CORE_READY_FILE} 2>nul & exit /b 0`
    : `touch ${CORE_READY_FILE} 2>/dev/null; exit 0`

// mihomo runs its post-up through "cmd.exe", which Go looks up in PATH alone: unlike Windows itself
// it never falls back to System32, so a PATH without it stops the core. The core gets the system
// folders instead of the user's PATH, and no lookup in its working directory.
function coreEnv(): NodeJS.ProcessEnv {
  if (process.platform !== 'win32') return { PATH: process.env.PATH }
  const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows'
  const system = path.join(root, 'System32')
  return {
    PATH: [system, root, path.join(system, 'Wbem')].join(';'),
    SystemRoot: root,
    ComSpec: path.join(system, 'cmd.exe'),
    NoDefaultCurrentDirectoryInExePath: '1'
  }
}

// Settles once the core being started has complete groups, or its start failed
let groupsReady: Promise<void> = Promise.resolve()
let groupsPending = false
let markGroupsReady = (): void => {}

function resetGroupsReady(): void {
  // A start replacing one still pending leaves its waiters waiting for this one
  if (groupsPending) return
  groupsPending = true
  groupsReady = new Promise((resolve) => {
    markGroupsReady = (): void => {
      groupsPending = false
      resolve()
    }
  })
}

// Requests made while the core starts wait for complete groups, instead of failing (and backing
// off) or catching providers half loaded. Bounded, so a core that never reports ready cannot
// block them.
export async function waitForGroupsReady(timeoutMs = 3000): Promise<void> {
  let timer: NodeJS.Timeout | undefined
  await Promise.race([
    groupsReady,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    })
  ])
  clearTimeout(timer)
}

function trackCoreStart<T>(starting: Promise<T>): Promise<T> {
  coreStarting = starting
  const settle = (): void => {
    if (coreStarting === starting) coreStarting = null
  }
  starting.then(settle, settle)
  return starting
}

// Resolves once no (re)start is in flight; the core state then tells whether the core came up
export async function waitForCoreStart(): Promise<void> {
  while (coreStarting) {
    await coreStarting.catch(() => {})
  }
}

export function startCore(detached = false): Promise<Promise<void>[]> {
  // A detached core is left running on quit, nothing waits for it
  if (detached) return launchCore(true)
  resetGroupsReady()
  const starting = trackCoreStart(launchCore())
  // A failed start has no groups to wait for
  starting.catch(() => markGroupsReady())
  return starting
}

// When the service cannot say, the start's own error is the one to report
async function serviceHasCore(core: ServiceCore): Promise<boolean> {
  const cores = await getServiceInstalledCores().catch(() => undefined)
  return !cores || core in cores
}

// The selected alpha core is gone, so the stable one becomes the choice. The settings then offer
// the alpha core for download.
async function chooseStableCore(title: string): Promise<void> {
  await patchAppConfig({ core: 'mihomo' })
  mainWindow?.webContents.send('appConfigUpdated')
  new Notification({ title: t(title), body: t('notification.alphaCoreMissingBody') }).show()
}

// The service fetching the alpha core it lacks, while the stable one stands in
let alphaFetch: Promise<void> | null = null

export function isAlphaFetching(): boolean {
  return alphaFetch !== null
}

// Through the running stable core. Once fetched, the alpha core replaces it, unless the user chose
// otherwise meanwhile; when it cannot be fetched, the stable one becomes the choice.
function fetchAlphaCore(): void {
  if (alphaFetch) return
  alphaFetch = (async (): Promise<void> => {
    try {
      await updateServiceCore('mihomo-alpha', await updateProxyPort())
    } catch (error) {
      await logManager(`Fetching the alpha core failed, ${error}`)
      if ((await getAppConfig()).core === 'mihomo-alpha') {
        await chooseStableCore('notification.alphaCoreFetchFailed')
      }
      return
    }
    await logManager('Fetched the alpha core')
    if ((await getAppConfig()).core === 'mihomo-alpha' && serviceLaunch?.core === 'mihomo') {
      await restartCore()
    }
  })()
    .catch((error) => logManager(`Switching to the fetched alpha core failed, ${error}`))
    .finally(() => {
      alphaFetch = null
      mainWindow?.webContents.send('alphaFetchChanged')
    })
  mainWindow?.webContents.send('alphaFetchChanged')
}

async function launchCore(detached = false): Promise<Promise<void>[]> {
  const {
    core: selected,
    diffWorkDir = false,
    corePermissionMode = 'elevated'
  } = await getAppConfig()
  const core = selected === 'mihomo-alpha' ? selected : 'mihomo'
  const { current } = await getProfileConfig()

  // A detached core outlives the app, which the service does on its own for the core it runs
  const wantService = corePermissionMode === 'service' && !detached
  const viaService = wantService && (await serviceAvailable())
  if (wantService && !viaService) {
    await runWithoutService()
  }

  // The service finds its cores itself, an alpha one possibly only in its own directory
  let corePath = mihomoCorePath(core)
  if (!viaService) {
    // Older configs may name the removed system core or an alpha core this build left out
    if (core !== 'mihomo' && !installedCores().includes(core)) {
      if (!wantService) {
        await chooseStableCore('notification.alphaCoreMissing')
        return launchCore(detached)
      }
      // The service's alpha core is out of reach until it is back
      corePath = mihomoCorePath('mihomo')
    }
    // An antivirus quarantining the binary leaves no other trace
    if (!existsSync(corePath)) {
      throw new CoreError('binary-missing', `${corePath}: ENOENT`)
    }
  }
  const { tun } = await getControledMihomoConfig()

  const { logLevel } = await generateProfile().catch((e) => {
    throw new CoreError('config-invalid', e)
  })
  // Checked by a local binary of the core; one only the service has reports errors as it starts.
  // The service runs a bundled core or its own download, never an alpha core the app downloaded.
  const testCorePath = viaService ? bundledCorePath(core) : corePath
  if (existsSync(testCorePath)) await checkProfile(testCorePath)
  const workDir = diffWorkDir ? mihomoProfileWorkDir(current) : mihomoWorkDir()
  if (viaService && !serviceCore && !child && nativeMenu) {
    const saved = await readStatusSession(dataDir())
    if (
      saved?.core === core &&
      saved.digest === configDigest(workDir, await getRuntimeConfigStr())
    ) {
      const status = await getServiceCoreStatus().catch(() => null)
      if (status?.pid === saved.pid && status.start_time === saved.start) {
        const started = await launchServiceCore(core, workDir, logLevel, true)
        await removeStatusSession(dataDir()).catch(() => {})
        return started
      }
    }
  }
  await stopCore()
  if (tun?.enable) {
    try {
      await setPublicDNS()
    } catch (error) {
      await writeFile(logPath(), `[Manager]: set dns failed, ${error}`, {
        flag: 'a'
      })
    }
  }
  if (viaService) {
    return launchServiceCore(core, workDir, logLevel).catch(async (error) => {
      if (core === 'mihomo' || (await serviceHasCore(core))) throw error
      // The alpha core the app downloaded before 1.7.0 is not in the service's directory
      await logManager('The service has no alpha core, the stable one runs while it is fetched')
      const started = await launchServiceCore('mihomo', workDir, logLevel)
      fetchAlphaCore()
      return started
    })
  }
  // The post-up command writes it relative to the core's working directory
  const readyFile = path.join(workDir, CORE_READY_FILE)
  if (!detached) {
    await rm(readyFile, { force: true })
  }
  const launched = spawn(
    corePath,
    [
      '-d',
      workDir,
      ctlParam,
      mihomoIpcPath(),
      // A detached core is left running on quit, nobody waits for it to be ready
      ...(detached ? [] : ['-post-up', POST_UP_COMMAND])
    ],
    {
      // The core resolves its own paths against -d, so this only places the ready file
      cwd: workDir,
      detached: detached,
      stdio: detached ? 'ignore' : undefined,
      env: coreEnv()
    }
  )
  const local: LocalCore = { process: launched, startup: coreStarting }
  child = local
  if (detached) {
    launched.unref()
    return new Promise((resolve) => {
      resolve([new Promise(() => {})])
    })
  }
  setCoreStatus('starting')
  const outputTail: string[] = []
  const rememberOutput = (data: Buffer): void => {
    outputTail.push(...data.toString().split('\n').filter(Boolean))
    outputTail.splice(0, outputTail.length - CORE_OUTPUT_TAIL)
  }
  // The log outlives this core, so its exit must not end it
  launched.stdout?.pipe(coreLog, { end: false })
  launched.stderr?.pipe(coreLog, { end: false })
  launched.stdout?.on('data', rememberOutput)
  launched.stderr?.on('data', rememberOutput)
  return new Promise((resolve, reject) => {
    let ready = false
    const isCurrent = (): boolean => child === local && !isStopping(launched)
    // A stop may time out without a close event while the controller is still starting.
    local.cancelStart = () => resolve([])
    launched.on('error', (error) => {
      if (!isCurrent()) return
      reject(isSpawnFailure(error) ? new CoreError('binary-missing', error) : error)
    })
    launched.on('close', async (code, signal) => {
      if (!isCurrent()) return
      void logManager(`Core closed, code: ${code}, signal: ${signal}`)
      const failure = new CoreError(
        'crashed',
        [`code: ${code}, signal: ${signal}`, ...outputTail].join('\n')
      )
      // Exiting before the controller came up would fail the same way on every retry
      if (!ready) {
        reject(failure)
        return
      }
      if (retry) {
        void logManager('Try Restart Core')
        retry--
        await restartCore()
      } else {
        await stopCore()
        reportCoreError(failure)
      }
    })
    // Matched by whole lines: a chunk can end mid-line, and one chunk often carries several stages
    // at once, as the rest of the config comes up within milliseconds of the controller
    let pendingOutput = ''
    // Kept from the first line on: the controller starts in parallel with the rest of the config,
    // so this can come before the line that says it is listening
    let sawTunPermissionError = false
    let checkTun: (() => void) | null = null
    launched.stdout?.on('data', async (data) => {
      if (!isCurrent()) return
      const text = pendingOutput + data.toString()
      const end = text.lastIndexOf('\n') + 1
      pendingOutput = text.slice(end)
      const str = text.slice(0, end)
      if (!str) return
      if (
        str.includes(
          'Start TUN listening error: configure tun interface: Connect: operation not permitted'
        )
      ) {
        sawTunPermissionError = true
      }
      if (
        (process.platform !== 'win32' && str.includes('External controller unix listen error')) ||
        (process.platform === 'win32' && str.includes('External controller pipe listen error'))
      ) {
        reject(`${t('tray.controllerListenError')}:\n${str}`)
      }

      if (process.platform === 'win32' && str.includes('updater: finished')) {
        await runCore(() => stopCore(true))
        return
      }

      const controllerUp =
        (process.platform !== 'win32' && str.includes('RESTful API unix listening at')) ||
        (process.platform === 'win32' && str.includes('RESTful API pipe listening at'))
      if (controllerUp) {
        ready = true
        local.cancelStart = undefined
        setCoreStatus('running')
        resolve([
          new Promise<void>((resolve, reject) => {
            let done = false
            let tunHandled = false

            const finish = async (): Promise<void> => {
              if (done) return
              done = true
              markGroupsReady()
              mainWindow?.webContents.send('groupsUpdated')
              mainWindow?.webContents.send('rulesUpdated')
              await new Promise((r) => setTimeout(r, 100))
              if (isCurrent()) await applyLogLevel(logLevel).catch(() => {})
              resolve()
            }

            checkTun = (): void => {
              if (!sawTunPermissionError || tunHandled) return
              tunHandled = true
              patchControledMihomoConfig({ tun: { enable: false } })
              mainWindow?.webContents.send('controledMihomoConfigUpdated')
              ipcMain.emit('updateTrayMenu')
              reject(t('tray.tunStartFailed'))
            }

            const since = Date.now()
            const poll = setInterval(() => {
              const exited = launched.exitCode !== null || launched.signalCode !== null
              // Providers fetched for the first time can take this long; past it the groups are
              // shown as they are
              const tooLong = Date.now() - since > 60_000
              if (exited || !isCurrent()) {
                clearInterval(poll)
                resolve()
                return
              }
              if (tooLong || existsSync(readyFile)) {
                clearInterval(poll)
                rm(readyFile, { force: true }).catch(() => {})
                finish()
              }
            }, 20)
          })
        ])
      }
      // Also runs for the chunk that brought the controller up, and for what came before it
      checkTun?.()
      if (controllerUp) {
        await startMihomoTraffic()
        if (!isCurrent()) return
        await startMihomoConnections()
        if (!isCurrent()) return
        startMihomoLogs(logLevel)
        retry = 10
      }
    })
  })
}

// Only the service owns a core that can safely outlive the UI. Locally launched
// Mihomo writes to Electron's stdout pipe and may exit with SIGPIPE if it closes.
const nativeMenu = process.platform === 'darwin' && app.isPackaged
let serviceLaunch: { core: ServiceCore; workDir: string } | undefined

export async function parkForStatus(stillHidden: () => boolean): Promise<boolean> {
  const launch = serviceLaunch
  const eligible = (): boolean =>
    nativeMenu &&
    !!launch &&
    serviceCore &&
    serviceLaunch === launch &&
    !serviceCoreBusy &&
    !coreStarting &&
    !serviceLostTimer &&
    getCoreState().status === 'running' &&
    stillHidden()
  if (!launch || !eligible()) return false
  const { pid, start_time } = await getServiceCoreStatus()
  if (
    typeof pid !== 'number' ||
    !Number.isSafeInteger(pid) ||
    pid <= 0 ||
    typeof start_time !== 'string' ||
    !start_time
  )
    return false
  await saveStatusSession(dataDir(), {
    core: launch.core,
    pid,
    start: start_time,
    digest: configDigest(launch.workDir, await getRuntimeConfigStr())
  })
  if (eligible()) return true
  await removeStatusSession(dataDir())
  return false
}

export async function quitFromStatus(): Promise<void> {
  await triggerSysProxy(false, false).catch(() => {})
  await stopCore()
  app.exit()
}

// The running core was started by the service, which keeps it running and restarts it on a crash
let serviceCore = false
// Our own start or stop of the service core is in flight, and handles what it causes
let serviceCoreBusy = false
let lastServiceEventKey = ''
let serviceLostTimer: NodeJS.Timeout | null = null
// Said once until the service works again, as every restart would repeat it
let serviceFallbackNotified = false
// A core the service restarts reads the level from its config file, which may differ
let serviceCoreLogLevel: LogLevel = 'info'

function logManager(message: string): Promise<void> {
  return writeFile(logPath(), `[Manager]: ${message}\n`, { flag: 'a' }).catch(() => {})
}

// A service still starting, e.g. at logon, gets a few seconds. One that is not installed, stopped
// or not set up for this user is not waited for.
async function serviceAvailable(): Promise<boolean> {
  const deadline = Date.now() + 10_000
  for (;;) {
    try {
      await testService()
      return true
    } catch (error) {
      if (!isServiceConnectionError(error)) {
        await logManager(`Service unavailable, ${error}`)
        return false
      }
      const status = await serviceStatus().catch(() => 'unknown')
      if (['not-installed', 'stopped', 'need-init'].includes(status) || Date.now() > deadline) {
        await logManager(`Service unavailable (${status}), ${error}`)
        return false
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

// Without the service the core runs with the app's own rights, which are not enough for TUN
async function runWithoutService(): Promise<void> {
  const { tun } = await getControledMihomoConfig()
  if (tun?.enable) {
    await patchControledMihomoConfig({ tun: { enable: false } })
    mainWindow?.webContents.send('controledMihomoConfigUpdated')
    ipcMain.emit('updateTrayMenu')
  }
  await logManager('Starting the core without the service')
  if (serviceFallbackNotified) return
  serviceFallbackNotified = true
  new Notification({
    title: t('notification.serviceUnavailable'),
    body: tun?.enable
      ? t('notification.serviceUnavailableTunOff')
      : t('notification.serviceUnavailableBody')
  }).show()
}

async function launchServiceCore(
  core: ServiceCore,
  workDir: string,
  logLevel: LogLevel,
  reconnect = false
): Promise<Promise<void>[]> {
  setCoreStatus('starting')
  serviceCoreBusy = true
  try {
    await serviceCoreEvents.start({
      onEvent: handleServiceCoreEvent,
      onDisconnect: handleServiceLost
    })
    // Returns once the core has applied the whole config, providers included
    if (!reconnect) {
      await startServiceCore({
        core,
        // The service adds the controller and its own post-up hook
        args: ['-d', workDir],
        max_log_file_size_mb: 20
      })
    }
  } catch (error) {
    serviceCoreEvents.stop()
    throw new CoreError('crashed', error)
  } finally {
    serviceCoreBusy = false
  }
  serviceCore = true
  serviceLaunch = { core, workDir }
  serviceFallbackNotified = false
  serviceCoreLogLevel = logLevel
  await logManager(reconnect ? 'Reconnected to service core' : 'Core started by the service')
  await resumeServiceCore()
  return [Promise.resolve()]
}

// Reconnects the app to a core the service (re)started
async function resumeServiceCore(): Promise<void> {
  setControllerViaService(true)
  await getAxios(true).catch(() => {})
  setCoreStatus('running')
  markGroupsReady()
  mainWindow?.webContents.send('groupsUpdated')
  mainWindow?.webContents.send('rulesUpdated')
  ipcMain.emit('updateTrayMenu')
  await applyLogLevel(serviceCoreLogLevel).catch(() => {})
  await startMihomoTraffic()
  await startMihomoConnections()
  startMihomoLogs(serviceCoreLogLevel)
}

function pauseServiceCoreStreams(): void {
  stopMihomoTraffic()
  stopMihomoConnections()
  stopMihomoLogs()
}

// Only what the service does on its own: a crash, its restart, or the service being stopped
function handleServiceCoreEvent(event: ServiceCoreEvent): void {
  // Every new subscriber is sent the last event again
  const key = event.seq !== undefined ? `${event.seq}` : `${event.type}|${event.time}|${event.pid}`
  if (key === lastServiceEventKey) return
  lastServiceEventKey = key
  if (!serviceCore || serviceCoreBusy || event.type === 'log') return

  const detail = [event.message, event.error].filter(Boolean).join(': ')
  logManager(`Service core event: ${event.type}${detail ? `, ${detail}` : ''}`)
  switch (event.type) {
    case 'exited':
      pauseServiceCoreStreams()
      setCoreStatus('stopped')
      // A clean exit may be mihomo restarting itself after an upgrade, which the service takes over
      if (event.error) reportCoreError(new CoreError('crashed', detail))
      break
    case 'restarting':
      setCoreStatus('starting')
      break
    case 'started':
    case 'ready':
    case 'takeover':
      if (getCoreState().status !== 'running') resumeServiceCore().catch(() => {})
      break
    case 'failed':
    case 'restart_failed':
      pauseServiceCoreStreams()
      reportCoreError(new CoreError('crashed', detail || event.type))
      break
    case 'stopped':
      pauseServiceCoreStreams()
      setCoreStatus('stopped')
      break
  }
}

// A restarting service is back within moments, with its core only if it did not stop cleanly: a
// clean stop forgets the core. A core that is not back is started again, through the service if
// it is there, or by the app itself.
function handleServiceLost(): void {
  if (!serviceCore || serviceCoreBusy || serviceLostTimer) return
  pauseServiceCoreStreams()
  setCoreStatus('starting')
  serviceLostTimer = setTimeout(async () => {
    serviceLostTimer = null
    if (!serviceCore) return
    try {
      await getServiceCoreStatus()
      await resumeServiceCore()
      return
    } catch (error) {
      if (!isServiceUnavailableError(error)) {
        await logManager(`Service is back without the core, ${error}`)
      }
    }
    await restartCore()
  }, 3000)
}

async function stopServiceCore(): Promise<void> {
  if (serviceLostTimer) {
    clearTimeout(serviceLostTimer)
    serviceLostTimer = null
  }
  // What the service reports about our own stop is not news
  serviceCoreEvents.stop()
  serviceCoreBusy = true
  try {
    await stopServiceCoreRequest()
  } catch (error) {
    // Nothing to stop when the service is gone, or runs no core
    if (!isServiceUnavailableError(error)) await logManager(`Stop service core failed, ${error}`)
  } finally {
    serviceCoreBusy = false
  }
  serviceCore = false
  serviceLaunch = undefined
  setControllerViaService(false)
}

export async function stopCore(force = false): Promise<void> {
  try {
    if (!force) {
      await recoverDNS()
    }
  } catch (error) {
    await writeFile(logPath(), `[Manager]: recover dns failed, ${error}`, {
      flag: 'a'
    })
  }

  stopMihomoTraffic()
  stopMihomoConnections()
  stopMihomoLogs()

  // Also a core the service brought back on its own, e.g. after the app quit without stopping it
  const { corePermissionMode = 'elevated' } = await getAppConfig()
  if (serviceCore || corePermissionMode === 'service') {
    await stopServiceCore()
  }

  if (nativeMenu) await removeStatusSession(dataDir()).catch(() => {})
  if (child) {
    const stopping = child
    await stopChildProcess(stopping.process, logManager)
    stopping.cancelStart?.()
    if (child !== stopping) return
    // A replacement launch owns pending group requests until it becomes ready.
    if (!coreStarting || coreStarting === stopping.startup) markGroupsReady()
    child = undefined
  }
  setCoreStatus('stopped')

  await getAxios(true).catch(() => {})

  if (existsSync(path.join(dataDir(), 'core.pid'))) {
    const pidString = await readFile(path.join(dataDir(), 'core.pid'), 'utf-8')
    const pid = parseInt(pidString.trim())
    if (!isNaN(pid)) {
      try {
        process.kill(pid, 0)
        process.kill(pid, 'SIGINT')
        await new Promise((resolve) => setTimeout(resolve, 1000))
        try {
          process.kill(pid, 0)
          process.kill(pid, 'SIGKILL')
        } catch {
          // ignore
        }
      } catch {
        // ignore
      }
    }
    await rm(path.join(dataDir(), 'core.pid')).catch(() => {})
  }
}

// A failed start leaves no core running, while a rejected readiness promise (e.g. TUN) does not
async function runCore(stop: () => Promise<void>): Promise<void> {
  let promises: Promise<void>[]
  try {
    // Tracked from the stop on, so nobody mistakes the stopped core for one that is down for good
    promises = await trackCoreStart(
      (async (): Promise<Promise<void>[]> => {
        await stop()
        return startCore()
      })()
    )
  } catch (e) {
    reportCoreError(e)
    return
  }
  try {
    await Promise.all(promises)
  } catch (e) {
    showError(t('tray.coreStartError'), `${e}`)
  }
}

export async function restartCore(): Promise<void> {
  await runCore(() => stopCore())
}

// The core's mixed port, which updates reach GitHub through. Nothing listens on it while no core
// runs, so they go direct.
async function updateProxyPort(): Promise<number> {
  if (getCoreState().status !== 'running') return 0
  return (await getRuntimeConfig())?.['mixed-port'] ?? 0
}

// With the service, it fetches the core into a directory only it can write to, and the core is
// restarted on it. Otherwise mihomo replaces its own binary.
export async function upgradeCore(): Promise<void> {
  const { core = 'mihomo', corePermissionMode = 'elevated' } = await getAppConfig()
  // By the mode, not by a running core: the service also fetches a core it could not start
  const result =
    serviceCore || corePermissionMode === 'service'
      ? await updateServiceCore(core, await updateProxyPort()).catch((error) => {
          // A core running without the service replaces its own binary
          if (serviceCore || !isServiceUnavailableError(error)) throw error
          return undefined
        })
      : undefined
  if (!result) {
    await mihomoUpgrade()
    return
  }
  if (!result.updated) throw new Error('already using latest version')
  await restartCore()
}

// Into the service's directory when the core runs with it, else into the app's data directory
export async function downloadAlpha(): Promise<void> {
  const { corePermissionMode = 'elevated' } = await getAppConfig()
  const proxyPort = await updateProxyPort()
  if (corePermissionMode === 'service') {
    try {
      await updateServiceCore('mihomo-alpha', proxyPort)
      return
    } catch (error) {
      if (!isServiceUnavailableError(error)) throw error
    }
  }
  await downloadAlphaCore(proxyPort)
}

// With the service, those it can run, which never include an alpha core the app downloaded for
// itself. Without it, those the app has.
export async function listInstalledCores(): Promise<AppConfig['core'][]> {
  const local = installedCores()
  const { corePermissionMode = 'elevated' } = await getAppConfig()
  if (corePermissionMode !== 'service') return local
  // An unreachable service leaves the core to the app, which runs its own
  const remote = await getServiceInstalledCores().catch(() => undefined)
  if (!remote) return local
  return (['mihomo', 'mihomo-alpha'] as const).filter((core) => core in remote)
}

export async function keepCoreAlive(): Promise<void> {
  // The service keeps running the core it started
  if (serviceCore) return
  try {
    await startCore(true)
    if (child?.process.pid) {
      await writeFile(path.join(dataDir(), 'core.pid'), child.process.pid.toString())
    }
  } catch (e) {
    showError(t('tray.coreStartError'), `${e}`)
  }
}

export async function quitWithoutCore(): Promise<void> {
  await keepCoreAlive()
  app.exit()
}

async function checkProfile(corePath?: string): Promise<void> {
  const { diffWorkDir = false } = await getAppConfig()
  const { current } = await getProfileConfig()
  await testConfigFile(
    diffWorkDir ? mihomoWorkConfigPath(current) : mihomoWorkConfigPath('work'),
    corePath
  )
}

// Throws a 'config-invalid' CoreError with mihomo's reasons when it rejects the config
export async function testConfigFile(configPath: string, testCorePath?: string): Promise<void> {
  const { core = 'mihomo' } = await getAppConfig()
  // A core the service runs is never an alpha core the app downloaded, which may be older
  const corePath = testCorePath ?? (serviceCore ? bundledCorePath(core) : mihomoCorePath(core))
  const execFilePromise = promisify(execFile)
  try {
    await execFilePromise(corePath, ['-t', '-f', configPath, '-d', mihomoTestDir()], {
      env: coreEnv()
    })
  } catch (error) {
    // The promisified execFile attaches stdout even when the binary never ran
    if (isSpawnFailure(error)) {
      throw new CoreError('binary-missing', error)
    }
    const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string }
    const errorLines = `${stdout}\n${stderr}`
      .split('\n')
      .filter((line) => /level=(error|fatal)/.test(line))
      .map((line) => line.split(/level=(?:error|fatal)/)[1].trim())
    if (errorLines.length > 0) {
      throw new CoreError('config-invalid', errorLines.join('\n'))
    }
    throw error
  }
}

export async function manualGrantCorePermition(
  cores?: ('mihomo' | 'mihomo-alpha')[]
): Promise<void> {
  const execFilePromise = promisify(execFile)

  const grantPermission = async (coreName: 'mihomo' | 'mihomo-alpha'): Promise<void> => {
    const corePath = mihomoCorePath(coreName)
    try {
      if (process.platform === 'darwin') {
        const escapedPath = corePath.replace(/"/g, '\\"')
        const shell = `chown root:admin \\"${escapedPath}\\" && chmod +sx \\"${escapedPath}\\"`
        const command = `do shell script "${shell}" with administrator privileges`
        await execFilePromise('osascript', ['-e', command])
      }
      if (process.platform === 'linux') {
        await execFilePromise('pkexec', [
          'bash',
          '-c',
          `chown root:root "${corePath}" && chmod +sx "${corePath}"`
        ])
      }
    } catch (error) {
      if (isPromptDismissed(error)) {
        throw new UserCancelledError()
      }
      throw error
    }
  }

  const targetCores = cores || installedCores()
  await Promise.all(targetCores.map((core) => grantPermission(core)))
}

export async function checkCorePermission(): Promise<{ mihomo: boolean; 'mihomo-alpha': boolean }> {
  const checkPermission = async (coreName: 'mihomo' | 'mihomo-alpha'): Promise<boolean> => {
    if (process.platform === 'win32') return false
    try {
      return hasCorePermission((await lstat(mihomoCorePath(coreName))).mode)
    } catch {
      return false
    }
  }

  const [mihomoPermission, mihomoAlphaPermission] = await Promise.all([
    checkPermission('mihomo'),
    checkPermission('mihomo-alpha')
  ])

  return {
    mihomo: mihomoPermission,
    'mihomo-alpha': mihomoAlphaPermission
  }
}

export async function revokeCorePermission(cores?: ('mihomo' | 'mihomo-alpha')[]): Promise<void> {
  const execFilePromise = promisify(execFile)

  const revokePermission = async (coreName: 'mihomo' | 'mihomo-alpha'): Promise<void> => {
    const corePath = mihomoCorePath(coreName)
    try {
      if (process.platform === 'darwin') {
        const escapedPath = corePath.replace(/"/g, '\\"')
        const shell = `chmod a-s \\"${escapedPath}\\"`
        const command = `do shell script "${shell}" with administrator privileges`
        await execFilePromise('osascript', ['-e', command])
      }
      if (process.platform === 'linux') {
        await execFilePromise('pkexec', ['bash', '-c', `chmod a-s "${corePath}"`])
      }
    } catch (error) {
      if (isPromptDismissed(error)) {
        throw new UserCancelledError()
      }
      throw error
    }
  }

  const targetCores = cores || installedCores()
  await Promise.all(targetCores.map((core) => revokePermission(core)))
}

export async function startNetworkDetection(): Promise<void> {
  const {
    onlyActiveDevice = false,
    networkDetectionBypass = [],
    networkDetectionInterval = 10,
    sysProxy = { enable: false },
    proxyMode = false
  } = await getAppConfig()
  const writeSysProxy = proxyMode && sysProxy.enable
  const device = (await getRuntimeConfig())?.tun?.device ?? defaultTunConfig.device
  if (networkDetectionTimer) {
    clearInterval(networkDetectionTimer)
  }
  const extendedBypass = networkDetectionBypass.concat(
    [device, 'lo', 'docker0', 'utun'].filter((item): item is string => item !== undefined)
  )

  networkDetectionTimer = setInterval(async () => {
    if (isAnyNetworkInterfaceUp(extendedBypass) && net.isOnline()) {
      if (networkDownHandled && !child) {
        const promises = await startCore()
        await Promise.all(promises)
        if (writeSysProxy) triggerSysProxy(true, onlyActiveDevice)
        networkDownHandled = false
      }
    } else {
      if (!networkDownHandled) {
        if (writeSysProxy) disableSysProxy(onlyActiveDevice)
        await stopCore()
        networkDownHandled = true
      }
    }
  }, networkDetectionInterval * 1000)
}

export async function stopNetworkDetection(): Promise<void> {
  if (networkDetectionTimer) {
    clearInterval(networkDetectionTimer)
    networkDetectionTimer = null
  }
}

function isAnyNetworkInterfaceUp(excludedKeywords: string[] = []): boolean {
  const interfaces = os.networkInterfaces()
  return Object.entries(interfaces).some(([name, ifaces]) => {
    if (excludedKeywords.some((keyword) => name.includes(keyword))) return false

    return ifaces?.some((iface) => {
      return !iface.internal && (iface.family === 'IPv4' || iface.family === 'IPv6')
    })
  })
}
