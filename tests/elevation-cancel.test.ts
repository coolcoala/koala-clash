import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ElevationCancelledError,
  execWithElevation,
  startElevated
} from '../src/main/utils/elevation'

const { execFile } = vi.hoisted(() => ({ execFile: vi.fn() }))
vi.mock('child_process', () => ({ execFile }))
vi.mock('../src/main/config/app', () => ({ patchAppConfig: vi.fn() }))

// Fails every run the way the promisified execFile does: the exit code as code, output attached
function failWith(code: number, stderr = ''): void {
  execFile.mockImplementation((...args: unknown[]) => {
    const done = args.at(-1) as (error: Error) => void
    done(Object.assign(new Error(`Command failed\n${stderr}`), { code, stdout: '', stderr }))
  })
}

async function failure(run: Promise<void>): Promise<unknown> {
  return run.then(
    () => expect.unreachable(),
    (error: unknown) => error
  )
}

describe('a dismissed elevation prompt', () => {
  const host = process

  function onPlatform(platform: NodeJS.Platform): void {
    vi.stubGlobal('process', Object.create(host, { platform: { value: platform } }))
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is ERROR_CANCELLED from the UAC prompt on Windows', async () => {
    onPlatform('win32')
    failWith(1223)
    const error = await failure(execWithElevation('schtasks.exe', ['/delete']))
    expect(error).toBeInstanceOf(ElevationCancelledError)
    expect((error as Error).cause).toMatchObject({ code: 1223 })
    expect(await failure(startElevated('setup.exe', ['/S']))).toBeInstanceOf(
      ElevationCancelledError
    )
  })

  it('is not another UAC failure', async () => {
    onPlatform('win32')
    failWith(1)
    const error = await failure(execWithElevation('schtasks.exe', ['/delete']))
    expect(error).not.toBeInstanceOf(ElevationCancelledError)
    expect((error as Error).message).toMatch(/^Couldn't get administrator rights/)
  })

  it('is exit code 126 from pkexec on Linux, unlike a failed authentication', async () => {
    onPlatform('linux')
    failWith(126)
    expect(await failure(execWithElevation('/usr/bin/true', []))).toBeInstanceOf(
      ElevationCancelledError
    )
    failWith(127, 'Error executing command as another user: Not authorized')
    const error = await failure(execWithElevation('/usr/bin/true', []))
    expect(error).not.toBeInstanceOf(ElevationCancelledError)
    expect((error as Error).message).toMatch(/^Couldn't get administrator rights/)
  })

  it('is error -128 from osascript on macOS, in any language', async () => {
    onPlatform('darwin')
    for (const stderr of [
      '0:120: execution error: User canceled. (-128)\n',
      '0:120: execution error: Отменено пользователем. (-128)\n'
    ]) {
      failWith(1, stderr)
      expect(await failure(execWithElevation('/usr/bin/true', []))).toBeInstanceOf(
        ElevationCancelledError
      )
    }
  })

  it('is not another osascript error, whatever its message says', async () => {
    onPlatform('darwin')
    for (const stderr of [
      '0:120: execution error: The administrator user name or password was incorrect. (-60005)\n',
      '0:120: execution error: User canceled.\n',
      'execution error: User canceled. (-128) in the middle (2)\n'
    ]) {
      failWith(1, stderr)
      const error = await failure(execWithElevation('/usr/bin/true', []))
      expect(error).not.toBeInstanceOf(ElevationCancelledError)
      expect((error as Error).message).toMatch(/^Couldn't get administrator rights/)
    }
  })
})
