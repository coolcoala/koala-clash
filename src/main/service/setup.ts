import { appendFile, readFile, rm, writeFile } from 'fs/promises'
import path from 'path'
import { getAppConfig } from '../config/app'
import { checkElevateTask, deleteElevateTask, runElevateTaskSync } from '../sys/misc'
import { syncAutoRun } from '../sys/autoRun'
import { declineElevation, isRunningAsAdmin } from '../utils/elevation'
import { logPath, taskDir } from '../utils/dirs'
import { initService, installService, serviceStatus, startService } from './manager'

function isUserCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === 'UserCancelledError'
}

// The app quits right after a handover, so each line is written before going on
async function log(message: string): Promise<void> {
  await appendFile(logPath(), `[Service]: ${new Date().toISOString()} ${message}\n`).catch(() => {})
}

// Written before the handover to the elevation task and taken by the instance the task starts,
// which does not hand over again even when it is not elevated after all: a launch starts at most one
// more. A file, because the launcher passes param.txt on as one argument, with no room for a flag
// next to a deep link.
function handoverPath(): string {
  return path.join(taskDir(), 'handover.txt')
}

// Older than this, the instance the task was to start never came
const HANDOVER_TTL_MS = 2 * 60 * 1000

async function takeHandover(): Promise<boolean> {
  const written = Number(await readFile(handoverPath(), 'utf8').catch(() => ''))
  await rm(handoverPath(), { force: true }).catch(() => {})
  return written > 0 && Date.now() - written < HANDOVER_TTL_MS
}

// False when the task did not start, and this instance goes on
async function handOver(): Promise<boolean> {
  try {
    await writeFile(handoverPath(), String(Date.now()))
    runElevateTaskSync()
  } catch (error) {
    await rm(handoverPath(), { force: true }).catch(() => {})
    await log(`elevation task failed, ${error}`)
    return false
  }
  await log('handed over to the elevation task')
  return true
}

// The core runs through the service only once the service knows the app's key, so on Windows this
// runs before the core starts. Without a prompt when the app runs elevated: through the task an
// older version left, which the app is relaunched with once for this. Otherwise it asks once,
// unless the user declined before; the core then runs without the service. Returns false when
// this instance handed over to an elevated one and has to quit.
export async function prepareService(): Promise<boolean> {
  const { corePermissionMode = 'elevated', elevationDeclined = false } = await getAppConfig()
  if (process.platform !== 'win32' || corePermissionMode !== 'service') return true

  const handedOver = await takeHandover()
  const admin = await isRunningAsAdmin()
  const status = await serviceStatus().catch(() => 'unknown' as const)
  if (status !== 'running' || handedOver) {
    await log(
      `status ${status}, ${admin ? 'elevated' : 'not elevated'}${handedOver ? ', started by the elevation task' : ''}`
    )
  }
  // Not something a prompt would fix; the core runs without the service
  if (status === 'unknown' || status === 'paused') return true
  if (status !== 'running') {
    if (!admin && !handedOver && (await checkElevateTask()) && (await handOver())) return false
    if (!admin && elevationDeclined) return true
    try {
      if (status === 'not-installed') await installService()
      else if (status === 'stopped') await startService()
      await initService()
    } catch (error) {
      if (isUserCancelled(error)) await declineElevation()
      await log(`setup failed, ${error}`)
      return true
    }
    await log('set up')
  }

  // What elevated mode left behind, now that the service works; removable without a prompt
  if (admin) {
    await deleteElevateTask()
    await syncAutoRun().catch(() => {})
  }
  return true
}
