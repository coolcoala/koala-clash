import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { app } from 'electron'

// These features are hosted by Electron, not by the native menu or Mihomo.
export function canUseStatus(config: AppConfig, profiles: ProfileConfig): boolean {
  if (config.corePermissionMode !== 'service') return false
  if (config.disableTray || config.sysProxy.mode === 'auto' || config.networkDetection) return false
  if (Object.entries(config).some(([name, value]) => name.endsWith('Shortcut') && value)) {
    return false
  }
  return !(profiles.items ?? []).some(
    (item) => item.type === 'remote' && item.autoUpdate !== false && !!item.interval
  )
}

type StatusHandle = { cancel: () => void }

export async function startStatusHelper(language: string): Promise<StatusHandle | null> {
  if (process.platform !== 'darwin' || !app.isPackaged) return null

  try {
    const helper = spawn(
      join(process.resourcesPath, 'files', 'koala-status'),
      [String(process.pid), process.execPath, language],
      { detached: true, stdio: ['ignore', 'pipe', 'ignore'] }
    )

    return new Promise<StatusHandle | null>((resolve) => {
      const ready = 'READY\n'
      let response = ''
      let settled = false
      let cancelled = false

      const cancel = (): void => {
        if (cancelled || !helper.pid || helper.exitCode !== null || helper.signalCode !== null)
          return
        cancelled = true
        try {
          helper.kill()
        } catch {
          // The helper also exits if its parent stays alive past its own handoff deadline.
        }
      }

      const finish = (success: boolean): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        helper.stdout.off('data', onData)
        helper.stdout.destroy()
        helper.unref()
        if (!success) cancel()
        resolve(success ? { cancel } : null)
      }

      const fail = (): void => finish(false)
      const onData = (chunk: Buffer): void => {
        response += chunk.toString('utf8')
        if (!ready.startsWith(response)) fail()
        else if (response === ready) finish(true)
      }

      const timer = setTimeout(fail, 4000)
      helper.on('error', fail)
      helper.once('exit', fail)
      helper.once('close', fail)
      helper.stdout.once('error', fail)
      helper.stdout.once('close', fail)
      helper.stdout.once('end', fail)
      helper.stdout.on('data', onData)
    })
  } catch {
    return null
  }
}
