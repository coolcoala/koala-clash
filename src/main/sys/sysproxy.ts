import { getAppConfig } from '../config'
import { getMixedPort } from '../core/factory'
import { pacPort, startPacServer, stopPacServer } from '../resolve/server'
import { promisify } from 'util'
import { execFile } from 'child_process'
import { servicePath } from '../utils/dirs'
import { net, Notification } from 'electron'
import {
  disableProxy,
  serviceSysproxyEvents,
  setPac,
  setProxy,
  type ServiceSysproxyEvent
} from '../service/api'
import { t } from '../utils/i18n'

let defaultBypass: string[]
let triggerSysProxyTimer: NodeJS.Timeout | null = null
// Events from before the watch began are the service replaying its last one
let guardWatchStartedAt = 0
let lastGuardEventKey = ''
// The service keeps guarding until told otherwise, also once the app writes the proxy itself
let guardActive = false

export async function triggerSysProxy(enable: boolean, onlyActiveDevice: boolean): Promise<void> {
  if (net.isOnline()) {
    if (enable) {
      await setSysProxy(onlyActiveDevice)
    } else {
      await disableSysProxy(onlyActiveDevice)
    }
  } else {
    if (triggerSysProxyTimer) clearTimeout(triggerSysProxyTimer)
    triggerSysProxyTimer = setTimeout(() => triggerSysProxy(enable, onlyActiveDevice), 5000)
  }
}

async function setSysProxy(onlyActiveDevice: boolean): Promise<void> {
  if (process.platform === 'linux')
    defaultBypass = [
      'localhost',
      '.local',
      '127.0.0.1/8',
      '192.168.0.0/16',
      '10.0.0.0/8',
      '172.16.0.0/12',
      '::1'
    ]
  if (process.platform === 'darwin')
    defaultBypass = [
      '127.0.0.1/8',
      '192.168.0.0/16',
      '10.0.0.0/8',
      '172.16.0.0/12',
      'localhost',
      '*.local',
      '*.crashlytics.com',
      '<local>'
    ]
  if (process.platform === 'win32')
    defaultBypass = [
      'localhost',
      '127.*',
      '192.168.*',
      '10.*',
      '172.16.*',
      '172.17.*',
      '172.18.*',
      '172.19.*',
      '172.20.*',
      '172.21.*',
      '172.22.*',
      '172.23.*',
      '172.24.*',
      '172.25.*',
      '172.26.*',
      '172.27.*',
      '172.28.*',
      '172.29.*',
      '172.30.*',
      '172.31.*',
      '<local>'
    ]
  await startPacServer()
  const { sysProxy } = await getAppConfig()
  const { mode, host, bypass = defaultBypass, settingMode = 'exec' } = sysProxy
  const port = await getMixedPort()
  const execFilePromise = promisify(execFile)
  const useService = settingMode === 'service'
  const guard = useService && !!sysProxy.guard
  if (!useService && guardActive) {
    await disableProxy('', onlyActiveDevice).catch(() => {})
    watchGuard(false)
  }

  switch (mode || 'manual') {
    case 'auto': {
      if (useService) {
        try {
          await setPac(`http://${host || '127.0.0.1'}:${pacPort}/pac`, '', onlyActiveDevice, guard)
        } catch {
          throw new Error(t('error.serviceMayNotInstalled'))
        }
        watchGuard(guard)
      } else {
        await execFilePromise(servicePath(), [
          'sysproxy',
          'pac',
          '--url',
          `http://${host || '127.0.0.1'}:${pacPort}/pac`
        ])
      }
      break
    }

    case 'manual': {
      if (port != 0) {
        if (useService) {
          try {
            await setProxy(
              `${host || '127.0.0.1'}:${port}`,
              bypass.join(','),
              '',
              onlyActiveDevice,
              guard
            )
          } catch {
            throw new Error(t('error.serviceMayNotInstalled'))
          }
          watchGuard(guard)
        } else {
          await execFilePromise(servicePath(), [
            'sysproxy',
            'proxy',
            '--server',
            `${host || '127.0.0.1'}:${port}`,
            '--bypass',
            process.platform === 'win32' ? bypass.join(';') : bypass.join(',')
          ])
        }
      }
      break
    }
  }
}

export async function disableSysProxy(onlyActiveDevice: boolean): Promise<void> {
  await stopPacServer()
  watchGuard(false)
  const { sysProxy } = await getAppConfig()
  const { settingMode = 'exec' } = sysProxy
  const execFilePromise = promisify(execFile)

  if (settingMode === 'service') {
    try {
      await disableProxy('', onlyActiveDevice)
      return
    } catch {
      // A proxy left pointing at a stopped core cuts the user off, the command can still clear it
    }
  }
  await execFilePromise(servicePath(), ['sysproxy', 'disable'])
}

function watchGuard(enabled: boolean): void {
  guardActive = enabled
  if (!enabled) {
    serviceSysproxyEvents.stop()
    return
  }
  guardWatchStartedAt = Date.now()
  serviceSysproxyEvents.start({ onEvent: notifyGuardEvent, onDisconnect: () => {} })
}

function notifyGuardEvent(event: ServiceSysproxyEvent): void {
  if (event.type !== 'guard_restored' && event.type !== 'guard_restore_failed') return
  if (Date.parse(event.time) < guardWatchStartedAt) return
  const key = `${event.type}:${event.seq ?? ''}:${event.time}`
  if (key === lastGuardEventKey) return
  lastGuardEventKey = key
  new Notification(
    event.type === 'guard_restored'
      ? { title: t('notification.sysProxyRestored') }
      : {
          title: t('notification.sysProxyRestoreFailed'),
          body: event.error || event.message || ''
        }
  ).show()
}
