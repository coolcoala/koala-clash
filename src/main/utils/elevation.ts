import { execFile } from 'child_process'
import { promisify } from 'util'
import { patchAppConfig } from '../config/app'
import { t } from './i18n'

const execFilePromise = promisify(execFile)

/**
 * Argument the app is relaunched with when the user dismisses the UAC prompt.
 * It suppresses the elevation attempt for that run, before the refusal is persisted.
 */
export const ELEVATION_DECLINED_ARG = 'elevation-declined'

/**
 * Remember that the user refused to elevate, so the request is not repeated on every launch,
 * and fall back to a setup that works without admin rights: system proxy instead of TUN.
 * Elevation can still be requested later from the core settings page.
 */
export async function declineElevation(): Promise<void> {
  await patchAppConfig({ elevationDeclined: true, mainSwitchMode: 'sysproxy' })
}

// ERROR_CANCELLED: the UAC prompt was dismissed. Its message is localized, the code is not.
const UAC_CANCELLED = 1223

// pkexec(1) exits with 126 when the dialog is dismissed, with 127 when authentication fails
const PKEXEC_DISMISSED = 126

// userCanceledErr. osascript exits with 1 on every error and localizes the message; only the
// error number it prints in parentheses at the end tells a dismissed prompt apart.
const OSASCRIPT_CANCELLED = -128

// The user dismissed the prompt for administrator rights
export class ElevationCancelledError extends Error {
  constructor(cause?: unknown) {
    super(t('error.userCancelled'), { cause })
    this.name = 'ElevationCancelledError'
  }
}

// A failed execFile carries the exit code as code; one that did not start, a string like ENOENT
function exitCode(error: unknown): unknown {
  return (error as { code?: unknown } | null | undefined)?.code
}

export function isPkexecDismissed(error: unknown): boolean {
  return exitCode(error) === PKEXEC_DISMISSED
}

export function isOsascriptCancelled(error: unknown): boolean {
  const stderr = (error as { stderr?: unknown } | null | undefined)?.stderr
  if (typeof stderr !== 'string') return false
  const errorNumber = /\((-?\d+)\)\s*$/.exec(stderr)?.[1]
  return errorNumber !== undefined && Number(errorNumber) === OSASCRIPT_CANCELLED
}

let isAdminCached: boolean | null = null

export async function isRunningAsAdmin(): Promise<boolean> {
  if (isAdminCached !== null) {
    return isAdminCached
  }

  try {
    await execFilePromise('net', ['session'], { timeout: 2000 })
    isAdminCached = true
    return true
  } catch {
    isAdminCached = false
    return false
  }
}

// For `do shell script`: the app's own path has a space in it ("Koala Clash.app")
function shellQuote(arg: string): string {
  return `'${arg.replace(/'/g, `'\\''`)}'`
}

function appleScriptQuote(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

// Start-Process through the UAC prompt. With wait it exits with the program's exit code, without
// it as soon as the program has started. A dismissed prompt exits with UAC_CANCELLED.
async function runAsAdministrator(command: string, args: string[], wait: boolean): Promise<void> {
  const quote = (value: string): string => `'${value.replace(/'/g, "''")}'`
  const start = `Start-Process -FilePath ${quote(command)} -ArgumentList @(${args.map(quote).join(',')}) -Verb RunAs -WindowStyle Hidden -PassThru${wait ? ' -Wait' : ''}`
  await execFilePromise(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `& { try { $p = ${start} } catch { if ($_.Exception.NativeErrorCode -eq ${UAC_CANCELLED} -or $_.Exception.InnerException.NativeErrorCode -eq ${UAC_CANCELLED}) { exit ${UAC_CANCELLED} }; throw }; exit ${wait ? '$p.ExitCode' : '0'} }`
    ],
    // Without wait only the prompt is waited for, and the user may leave it open for a while
    { timeout: wait ? 30000 : 0 }
  )
}

function windowsElevationError(error: unknown): Error {
  if (exitCode(error) === UAC_CANCELLED) return new ElevationCancelledError(error)
  return new Error(
    t('error.windowsElevationFailed', {
      error: error instanceof Error ? error.message : String(error)
    }),
    { cause: error }
  )
}

// Windows only: starts a program that needs administrator rights and does not wait for it, e.g.
// an installer that closes this app
export async function startElevated(command: string, args: string[]): Promise<void> {
  try {
    await runAsAdministrator(command, args, false)
  } catch (error) {
    throw windowsElevationError(error)
  }
}

export async function execWithElevation(command: string, args: string[]): Promise<void> {
  if (process.platform === 'win32') {
    try {
      if (await isRunningAsAdmin()) {
        await execFilePromise(command, args, { timeout: 30000 })
      } else {
        await runAsAdministrator(command, args, true)
      }
    } catch (error) {
      throw windowsElevationError(error)
    }
  } else if (process.platform === 'linux') {
    try {
      await execFilePromise('pkexec', [command, ...args])
    } catch (error) {
      if (isPkexecDismissed(error)) throw new ElevationCancelledError(error)
      throw new Error(
        t('error.linuxElevationFailed', {
          error: error instanceof Error ? error.message : String(error)
        }),
        { cause: error }
      )
    }
  } else if (process.platform === 'darwin') {
    const cmd = [command, ...args].map(shellQuote).join(' ')
    try {
      await execFilePromise('osascript', [
        '-e',
        `do shell script "${appleScriptQuote(cmd)}" with administrator privileges`
      ])
    } catch (error) {
      if (isOsascriptCancelled(error)) throw new ElevationCancelledError(error)
      throw new Error(
        t('error.macosElevationFailed', {
          error: error instanceof Error ? error.message : String(error)
        }),
        { cause: error }
      )
    }
  }
}
