import { appendFile } from 'fs/promises'
import { getAppConfig } from '../config/app'
import { checkElevateTask, deleteElevateTask, runElevateTaskSync } from '../sys/misc'
import { syncAutoRun } from '../sys/autoRun'
import { declineElevation, isRunningAsAdmin } from '../utils/elevation'
import { logPath } from '../utils/dirs'
import { initService, installService, serviceStatus, startService } from './manager'

function isUserCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === 'UserCancelledError'
}

// The core runs through the service only once the service knows the app's key, so on Windows this
// runs before the core starts. Without a prompt when the app runs elevated: through the task an
// older version left, which the app is relaunched with once for this. Otherwise it asks once,
// unless the user declined before; the core then runs without the service. Returns false when
// this instance handed over to an elevated one and has to quit.
export async function prepareService(): Promise<boolean> {
  const { corePermissionMode = 'elevated', elevationDeclined = false } = await getAppConfig()
  if (process.platform !== 'win32' || corePermissionMode !== 'service') return true

  const admin = await isRunningAsAdmin()
  const status = await serviceStatus().catch(() => 'unknown' as const)
  // Not something a prompt would fix; the core runs without the service
  if (status === 'unknown' || status === 'paused') return true
  if (status !== 'running') {
    if (!admin && (await checkElevateTask())) {
      try {
        runElevateTaskSync()
        return false
      } catch {
        // A task that does not run leaves the prompt below
      }
    }
    if (!admin && elevationDeclined) return true
    try {
      if (status === 'not-installed') await installService()
      else if (status === 'stopped') await startService()
      await initService()
    } catch (error) {
      if (isUserCancelled(error)) await declineElevation()
      await appendFile(logPath(), `[Service]: setup failed, ${error}\n`).catch(() => {})
      return true
    }
  }

  // What elevated mode left behind, now that the service works; removable without a prompt
  if (admin) {
    await deleteElevateTask()
    await syncAutoRun().catch(() => {})
  }
  return true
}
