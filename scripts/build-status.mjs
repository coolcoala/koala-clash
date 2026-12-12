import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const source = fileURLToPath(new URL('../native/KoalaStatus.swift', import.meta.url))

export async function buildStatus(platform, arch, targetPath) {
  if (platform !== 'darwin') return
  const cpu = arch === 'arm64' ? 'arm64' : arch === 'x64' ? 'x86_64' : null
  if (!cpu) throw new Error(`Unsupported macOS status helper architecture: ${arch}`)

  const target = resolve(targetPath)
  await mkdir(dirname(target), { recursive: true })
  const temp = await mkdtemp(join(dirname(target), '.build-status-'))
  try {
    const binary = join(temp, 'koala-status')
    await run('xcrun', [
      '--sdk',
      'macosx',
      'swiftc',
      '-parse-as-library',
      '-Osize',
      '-target',
      `${cpu}-apple-macosx13.0`,
      '-framework',
      'AppKit',
      source,
      '-o',
      binary
    ])
    await rename(binary, target)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
