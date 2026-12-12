import { createHash } from 'node:crypto'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ServiceCore } from '../service/api'

export type StatusSession = {
  digest: string
  core: ServiceCore
  pid: number
  start: string
}

export function configDigest(workDir: string, yaml: string): string {
  return createHash('sha256').update(workDir).update('\0').update(yaml).digest('hex')
}

export async function saveStatusSession(directory: string, session: StatusSession): Promise<void> {
  const file = join(directory, 'mihomo-session.json')
  await writeFile(file + '.tmp', JSON.stringify(session), { mode: 0o600 })
  await rename(file + '.tmp', file)
}

export async function removeStatusSession(directory: string): Promise<void> {
  await rm(join(directory, 'mihomo-session.json'), { force: true })
}

export async function readStatusSession(directory: string): Promise<StatusSession | undefined> {
  try {
    const value = JSON.parse(await readFile(join(directory, 'mihomo-session.json'), 'utf8'))
    if (
      typeof value.digest === 'string' &&
      (value.core === 'mihomo' || value.core === 'mihomo-alpha') &&
      Number.isSafeInteger(value.pid) &&
      value.pid > 0 &&
      typeof value.start === 'string' &&
      value.start
    )
      return value
  } catch {
    // Ordinary launch or a session that did not finish saving.
  }
  return undefined
}
