import { app, safeStorage } from 'electron'

const ENCRYPTED_PREFIX = 'enc:'

// Windows reports a key store it cannot reach yet this way; the stored value is still good
const TEMPORARILY_UNAVAILABLE = 'temporarily unavailable'
const DECRYPT_ATTEMPTS = 3
const RETRY_DELAY_MS = 1000

export class SecretUnavailableError extends Error {
  constructor(cause: unknown) {
    super('Encrypted value cannot be read right now', { cause })
    this.name = 'SecretUnavailableError'
  }
}

// Async safeStorage rejects before the app is ready
async function encryptionAvailable(): Promise<boolean> {
  await app.whenReady()
  return safeStorage.isAsyncEncryptionAvailable()
}

export function isEncrypted(text: string): boolean {
  if (!text) return false
  return text.startsWith(ENCRYPTED_PREFIX)
}

export async function encryptString(plainText: string): Promise<string> {
  if (!plainText || isEncrypted(plainText)) return plainText
  if (!(await encryptionAvailable())) return plainText

  try {
    const buffer = await safeStorage.encryptStringAsync(plainText)
    return ENCRYPTED_PREFIX + buffer.toString('base64')
  } catch {
    return plainText
  }
}

export interface DecryptedString {
  value: string
  // The key store rotated its key: store the value again to encrypt it with the current one
  shouldReEncrypt: boolean
}

// A value that is not encrypted is returned as is. An empty value means it cannot be decrypted
// for good; SecretUnavailableError means it may be readable on a later try, so keep it stored.
export async function decryptString(text: string): Promise<DecryptedString> {
  if (!isEncrypted(text)) return { value: text, shouldReEncrypt: false }
  if (!(await encryptionAvailable())) return { value: '', shouldReEncrypt: false }

  const buffer = Buffer.from(text.substring(ENCRYPTED_PREFIX.length), 'base64')
  for (let attempt = 1; ; attempt++) {
    try {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(buffer)
      return { value: result, shouldReEncrypt }
    } catch (e) {
      const temporary = e instanceof Error && e.message.includes(TEMPORARILY_UNAVAILABLE)
      if (!temporary) return { value: '', shouldReEncrypt: false }
      if (attempt === DECRYPT_ATTEMPTS) throw new SecretUnavailableError(e)
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    }
  }
}
