import { SERVICE_NAME, isPortable, servicePath } from '../utils/dirs'
import { execWithElevation } from '../utils/elevation'
import { t } from '../utils/i18n'
import { KeyManager } from './key'
import { initServiceAPI, getServiceAxios, ping, test, isServiceAuthError } from './api'
import { getAppConfig, patchAppConfig } from '../config/app'
import { decryptString, SecretUnavailableError, type DecryptedString } from '../utils/encrypt'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFilePromise = promisify(execFile)

let keyManager: KeyManager | null = null

export async function initKeyManager(): Promise<KeyManager> {
  if (keyManager) {
    return keyManager
  }

  keyManager = new KeyManager()

  const config = await getAppConfig()
  let stored: DecryptedString = { value: '', shouldReEncrypt: false }
  try {
    stored = await decryptString(config.serviceAuthKey ?? '')
  } catch (e) {
    if (e instanceof SecretUnavailableError) {
      // A new pair would replace the one the service knows, and only an elevated reinstall
      // restores it: run unsigned this time and read the stored pair on the next launch
      initServiceAPI(keyManager)
      return keyManager
    }
    // Unreadable for good: a new pair below
  }

  let restored = false
  if (stored.value) {
    try {
      const [publicKey, privateKey] = stored.value.split(':')
      if (publicKey && privateKey) {
        keyManager.setKeyPair(publicKey, privateKey)
        restored = true
      }
    } catch {
      // ignore
    }
  }
  if (restored) {
    initServiceAPI(keyManager)
    if (stored.shouldReEncrypt) {
      // The old ciphertext still decrypts, so a failed write only postpones this
      await patchAppConfig({ serviceAuthKey: stored.value }).catch(() => {})
    }
    return keyManager
  }

  const keyPair = keyManager.generateKeyPair()
  await patchAppConfig({
    serviceAuthKey: `${keyPair.publicKey}:${keyPair.privateKey}`
  })

  initServiceAPI(keyManager)
  return keyManager
}

export function getKeyManager(): KeyManager {
  if (!keyManager) {
    throw new Error(t('error.keyManagerNotInitializedHint'))
  }
  return keyManager
}

export function getPublicKey(): string {
  return getKeyManager().getPublicKey()
}

class UserCancelledError extends Error {
  constructor(message = t('error.userCancelled')) {
    super(message)
    this.name = 'UserCancelledError'
  }
}

function isUserCancelledError(error: unknown): boolean {
  if (error instanceof UserCancelledError) {
    return true
  }
  const errorMsg = error instanceof Error ? error.message : String(error)
  return (
    errorMsg.includes(t('error.userCancelledCheck')) ||
    errorMsg.includes('User canceled') ||
    errorMsg.includes('(-128)') ||
    errorMsg.includes('user cancelled') ||
    errorMsg.includes('dismissed')
  )
}

export function exportPublicKey(): string {
  return getPublicKey()
}

export function getAxios() {
  return getServiceAxios()
}

interface ServiceCommandResult {
  msg?: string
  error?: string
  status?: { state?: string; error?: string }
}

// The service prints its result as an indented JSON object, possibly after other output. Only the
// unindented braces delimit it, nested objects are indented.
function parseServiceCommandResult(output: string): ServiceCommandResult | null {
  let last: ServiceCommandResult | null = null
  let lines: string[] = []
  for (const line of output.split(/\r?\n/)) {
    if (line === '{') {
      lines = [line]
      continue
    }
    if (lines.length === 0) continue
    lines.push(line)
    if (line !== '}') continue
    try {
      last = JSON.parse(lines.join('\n')) as ServiceCommandResult
    } catch {
      // ignore
    }
    lines = []
  }
  return last
}

// The service accepts requests only from the user it was initialised for
async function authorizedPrincipalArgs(): Promise<string[]> {
  if (process.platform === 'win32') {
    // The user's own SID: an elevated token keeps it, so this also holds when run as admin
    const { stdout } = await execFilePromise('whoami', ['/user', '/fo', 'csv', '/nh'])
    const sid = stdout.match(/S-1-[\d-]+/)?.[0]
    if (!sid) {
      throw new Error(t('error.serviceInitFailed', { error: `whoami: ${stdout.trim()}` }))
    }
    return ['--authorized-sid', sid]
  }
  return ['--authorized-uid', String(process.getuid?.() ?? '')]
}

async function waitForServiceReady(timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      await test()
      return
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw lastError
}

// Registered on a binary in the portable folder, the service would run whatever a user put there
function refusePortable(): void {
  if (isPortable()) throw new Error(t('error.servicePortable'))
}

export async function initService(): Promise<void> {
  refusePortable()
  // The key is kept across inits, so a running core's controller stays reachable
  const currentKeyManager = await initKeyManager()

  try {
    await execWithElevation(servicePath(), [
      'service',
      'init',
      '--public-key',
      currentKeyManager.getPublicKey(),
      ...(await authorizedPrincipalArgs())
    ])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(
      t('error.serviceInitFailed', {
        error: error instanceof Error ? error.message : String(error)
      }),
      { cause: error }
    )
  }

  // A running service restarts to pick up the key
  await waitForServiceReady()
}

export async function installService(): Promise<void> {
  refusePortable()
  const execPath = servicePath()

  try {
    await execWithElevation(execPath, ['service', 'install'])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(
      t('error.serviceInstallFailed', {
        error: error instanceof Error ? error.message : String(error)
      }),
      { cause: error }
    )
  }
}

export async function uninstallService(): Promise<void> {
  // `service uninstall` stops the service first, and on Windows gives up on one already stopped
  const stopped = process.platform === 'win32' && (await serviceStatus()) === 'stopped'

  try {
    if (stopped) await execWithElevation('sc.exe', ['delete', SERVICE_NAME])
    else await execWithElevation(servicePath(), ['service', 'uninstall'])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(
      t('error.serviceUninstallFailed', {
        error: error instanceof Error ? error.message : String(error)
      }),
      { cause: error }
    )
  }
}

export async function startService(): Promise<void> {
  const execPath = servicePath()

  try {
    await execWithElevation(execPath, ['service', 'start'])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(
      t('error.serviceStartFailed', {
        error: error instanceof Error ? error.message : String(error)
      }),
      { cause: error }
    )
  }
}

export async function stopService(): Promise<void> {
  const execPath = servicePath()

  try {
    await execWithElevation(execPath, ['service', 'stop'])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(
      t('error.serviceStopFailed', {
        error: error instanceof Error ? error.message : String(error)
      }),
      { cause: error }
    )
  }
}

export async function restartService(): Promise<void> {
  const execPath = servicePath()

  try {
    await execWithElevation(execPath, ['service', 'restart'])
  } catch (error) {
    if (isUserCancelledError(error)) {
      throw new UserCancelledError()
    }
    throw new Error(
      t('error.serviceRestartFailed', {
        error: error instanceof Error ? error.message : String(error)
      }),
      { cause: error }
    )
  }
}

export async function serviceStatus(): Promise<
  'running' | 'stopped' | 'not-installed' | 'paused' | 'unknown' | 'need-init'
> {
  let output: string
  try {
    const { stdout, stderr } = await execFilePromise(servicePath(), ['service', 'status'])
    output = `${stdout}\n${stderr}`
  } catch (error) {
    // Exits non-zero for a service that is not installed, with the result still printed
    const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string }
    output = `${stdout}\n${stderr}`
  }
  const state = parseServiceCommandResult(output)?.status?.state
  if (state === 'not-installed') {
    return 'not-installed'
  }

  try {
    await ping()
  } catch (error) {
    // The pipe or socket is there but restricted to the user the service was initialised for
    const message = error instanceof Error ? error.message : String(error)
    if (/EACCES|EPERM|permission denied|access is denied/i.test(message)) {
      return 'need-init'
    }
    return state === undefined ? 'unknown' : 'stopped'
  }
  try {
    await test()
    return 'running'
  } catch (error) {
    return isServiceAuthError(error) ? 'need-init' : 'unknown'
  }
}

export async function testServiceConnection(): Promise<boolean> {
  try {
    await test()
    return true
  } catch {
    return false
  }
}
