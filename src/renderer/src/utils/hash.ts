import { md5 } from '@noble/hashes/legacy.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'

export class HashType {
  private hashValue: string

  constructor(hash: string) {
    this.hashValue = hash
  }

  static makeHash(data: string): HashType {
    // mihomo names a provider file without `path` by the MD5 of its URL
    const hash = bytesToHex(md5(utf8ToBytes(data)))
    return new HashType(hash)
  }

  equal(hash: HashType): boolean {
    return this.hashValue === hash.hashValue
  }

  toString(): string {
    return this.hashValue
  }

  isValid(): boolean {
    return this.hashValue.length === 32
  }
}

export function getHash(name: string): string {
  const hash = HashType.makeHash(name)
  return hash.toString()
}
