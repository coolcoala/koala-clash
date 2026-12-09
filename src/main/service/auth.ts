import crypto from 'crypto'
import type { KeyManager } from './key'

// Auth V2, as the service checks it (route/auth/middleware.go): an Ed25519 signature over the
// request, a digest of the exact body bytes, a ±30 s clock window and a nonce seen only once.
// Kept apart from the transport so it can be checked against the service's own code.

// Go's url.QueryEscape: the service re-encodes the query with it before checking the signature
function goQueryEscape(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+')
}

// Go sorts strings by their UTF-8 bytes
function byteOrder(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a), Buffer.from(b))
}

function canonicalQuery(search: string): string {
  const params = new URLSearchParams(search)
  return [...new Set(params.keys())]
    .sort(byteOrder)
    .flatMap((key) =>
      params
        .getAll(key)
        .sort(byteOrder)
        .map((value) => `${goQueryEscape(key)}=${goQueryEscape(value)}`)
    )
    .join('&')
}

export function signedHeaders(
  keyManager: KeyManager,
  method: string,
  pathWithQuery: string,
  body: Buffer = Buffer.alloc(0)
): Record<string, string> {
  const url = new URL(pathWithQuery, 'http://localhost')
  const bodyHash = crypto.createHash('sha256').update(body).digest('hex')
  const timestamp = Date.now().toString()
  const nonce = crypto.randomBytes(16).toString('base64url')
  const keyId = keyManager.getKeyID()
  const canonical = [
    'SPARKLE-AUTH-V2',
    timestamp,
    nonce,
    keyId,
    method.toUpperCase(),
    url.pathname || '/',
    canonicalQuery(url.search),
    bodyHash
  ].join('\n')
  return {
    'X-Auth-Version': '2',
    'X-Key-Id': keyId,
    'X-Nonce': nonce,
    'X-Content-SHA256': bodyHash,
    'X-Timestamp': timestamp,
    'X-Signature': keyManager.signData(canonical)
  }
}

// The bytes the digest covers; sent as a Buffer, which axios passes through unchanged
export function requestBody(data: unknown): Buffer {
  if (data == null) return Buffer.alloc(0)
  if (Buffer.isBuffer(data)) return data
  if (typeof data === 'string') return Buffer.from(data)
  return Buffer.from(JSON.stringify(data))
}
