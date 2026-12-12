import { readFileSync } from 'fs'
import { readFile, writeFile, rename, unlink } from 'fs/promises'
import { appConfigPath } from '../utils/appPaths'
import { parseYaml, stringifyYaml } from '../utils/yaml'
import { deepMerge } from '../utils/merge'
import { defaultConfig } from '../utils/template'
import { encryptString, isEncrypted } from '../utils/encrypt'

let appConfig: AppConfig | undefined
let pending: Promise<void> = Promise.resolve()

const ENCRYPTED_FIELDS = ['serviceAuthKey'] as const

// A failed operation rejects only its own caller. Later reads and writes can still run.
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation)
  pending = result.then(
    () => {},
    () => {}
  )
  return result
}

function parseConfig(raw: string): AppConfig | undefined {
  try {
    const config = parseYaml<AppConfig>(raw)
    if (
      config?.sysProxy &&
      typeof config.sysProxy === 'object' &&
      !Array.isArray(config.sysProxy)
    ) {
      return dropPlainSecrets(config)
    }
  } catch {
    // A malformed document is unusable just like an incomplete one.
  }
  return undefined
}

async function readConfig(): Promise<AppConfig> {
  const file = appConfigPath()
  for (const candidate of [file, `${file}.backup`]) {
    try {
      const config = parseConfig(await readFile(candidate, 'utf8'))
      if (config) return config
    } catch {
      // Try the next copy.
    }
  }
  return structuredClone(defaultConfig)
}

async function replaceFile(file: string, content: string): Promise<void> {
  const tmp = `${file}.tmp`
  try {
    await writeFile(tmp, content, 'utf8')
    await rename(tmp, file)
  } catch (error) {
    await unlink(tmp).catch(() => {})
    throw error
  }
}

async function safeWriteConfig(content: string): Promise<void> {
  const file = appConfigPath()
  const previous = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
  })
  // A damaged primary must never replace the last usable backup.
  if (previous && parseConfig(previous)) await replaceFile(`${file}.backup`, previous)
  await replaceFile(file, content)
}

// Secrets stay encrypted in memory and are decrypted where they are used (decryptString), since
// safeStorage only decrypts once the app is ready. A value stored in plain text is not trusted.
function dropPlainSecrets(config: AppConfig): AppConfig {
  const result = { ...config }

  for (const field of ENCRYPTED_FIELDS) {
    const value = result[field]
    if (value && typeof value === 'string' && !isEncrypted(value)) {
      ;(result[field] as string) = ''
    }
  }

  return result
}

async function encryptConfig(config: AppConfig): Promise<AppConfig> {
  const result = { ...config }

  for (const field of ENCRYPTED_FIELDS) {
    const value = result[field]
    if (value && typeof value === 'string') {
      ;(result[field] as string) = await encryptString(value)
    }
  }

  return result
}

export async function getAppConfig(force = false): Promise<AppConfig> {
  if (appConfig && !force) return appConfig
  return enqueue(async () => {
    if (force || !appConfig) appConfig = await readConfig()
    return appConfig
  })
}

export function patchAppConfig(patch: Partial<AppConfig>): Promise<void> {
  return enqueue(async () => {
    const current = appConfig ?? (await readConfig())
    const next = deepMerge(structuredClone(current), patch)
    const encrypted = await encryptConfig(next)
    await safeWriteConfig(stringifyYaml(encrypted))
    appConfig = encrypted
  })
}

export function getAppConfigSync(): AppConfig {
  const file = appConfigPath()
  for (const candidate of [file, `${file}.backup`]) {
    try {
      const config = parseConfig(readFileSync(candidate, 'utf8'))
      if (config) return config
    } catch {
      // Try the next copy.
    }
  }
  return structuredClone(defaultConfig)
}
