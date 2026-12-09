import crypto from 'crypto'
import { t } from '../utils/i18n'

export interface KeyPair {
  publicKey: string
  privateKey: string
}

export class KeyManager {
  private publicKey: string | null = null
  private privateKey: string | null = null

  generateKeyPair(): KeyPair {
    const { publicKey: pubKeyObject, privateKey: privKeyPem } = crypto.generateKeyPairSync(
      'ed25519',
      {
        publicKeyEncoding: {
          type: 'spki',
          format: 'pem'
        },
        privateKeyEncoding: {
          type: 'pkcs8',
          format: 'pem'
        }
      }
    )

    const pubKeyPem = pubKeyObject as string
    const publicKey = pubKeyPem
      .replace('-----BEGIN PUBLIC KEY-----', '')
      .replace('-----END PUBLIC KEY-----', '')
      .replace(/[\n\r\s]/g, '')

    this.publicKey = publicKey
    this.privateKey = privKeyPem

    return { publicKey, privateKey: privKeyPem }
  }

  setKeyPair(publicKey: string, privateKey: string): void {
    if (!publicKey || !privateKey || publicKey.trim() === '' || privateKey.trim() === '') {
      throw new Error(t('error.keyCannotBeEmpty'))
    }
    this.publicKey = publicKey
    this.privateKey = privateKey
  }

  getPublicKey(): string {
    if (!this.publicKey) {
      throw new Error(t('error.publicKeyNotInitialized'))
    }
    return this.publicKey
  }

  getPrivateKey(): string {
    if (!this.privateKey) {
      throw new Error(t('error.privateKeyNotInitialized'))
    }
    return this.privateKey
  }

  signData(data: string): string {
    if (!this.privateKey) {
      throw new Error(t('error.privateKeyNotInitialized'))
    }

    const keyObject = crypto.createPrivateKey({
      key: this.privateKey,
      format: 'pem'
    })

    const signature = crypto.sign(null, Buffer.from(data), keyObject)
    return signature.toString('base64')
  }

  // Auth V2 names the key in every request: SHA-256 of its DER bytes, as the service computes it
  getKeyID(): string {
    return computeKeyId(this.getPublicKey())
  }

  isInitialized(): boolean {
    return (
      this.publicKey !== null &&
      this.privateKey !== null &&
      this.publicKey.trim() !== '' &&
      this.privateKey.trim() !== ''
    )
  }

  clear(): void {
    this.publicKey = null
    this.privateKey = null
  }
}

export function computeKeyId(publicKey: string): string {
  const keyBytes = Buffer.from(publicKey.trim(), 'base64')
  if (keyBytes.length === 0) {
    throw new Error(t('error.publicKeyNotInitialized'))
  }
  return crypto.createHash('sha256').update(keyBytes).digest('hex')
}

export function generateKeyPair(): KeyPair {
  const manager = new KeyManager()
  return manager.generateKeyPair()
}

export function signData(privateKey: string, data: string): string {
  const keyObject = crypto.createPrivateKey({
    key: privateKey,
    format: 'pem'
  })

  const signature = crypto.sign(null, Buffer.from(data), keyObject)
  return signature.toString('base64')
}
