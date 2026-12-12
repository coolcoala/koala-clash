import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canUseStatus, startStatusHelper } from '../src/main/statusHelper'
import { defaultConfig } from '../src/main/utils/template'

const { spawn, app } = vi.hoisted(() => ({ spawn: vi.fn(), app: { isPackaged: true } }))
vi.mock('node:child_process', () => ({ spawn }))
vi.mock('electron', () => ({ app }))

describe('native menu eligibility', () => {
  const manual = { items: [] }
  const service: AppConfig = { ...defaultConfig, corePermissionMode: 'service' }
  const subscription: ProfileItem = { id: 's', type: 'remote', name: 'Subscriptions', interval: 30 }

  it('allows manual profiles, local files and disabled subscription timers', () => {
    expect(canUseStatus(defaultConfig, manual)).toBe(false)
    expect(canUseStatus(service, manual)).toBe(true)
    expect(
      canUseStatus(
        { ...service, showWindowShortcut: '' },
        {
          items: [
            { ...subscription, type: 'local' },
            { ...subscription, interval: 0 },
            { ...subscription, autoUpdate: false }
          ]
        }
      )
    ).toBe(true)
  })

  it('keeps Electron for a subscription timer, including a non-selected profile', () => {
    expect(canUseStatus(service, { current: 'other', items: [subscription] })).toBe(false)
    expect(canUseStatus(service, { items: [{ ...subscription, autoUpdate: true }] })).toBe(false)
  })

  it.each([
    { disableTray: true },
    { sysProxy: { enable: true, mode: 'auto' as const } },
    { networkDetection: true },
    { showWindowShortcut: 'X' },
    { triggerSysProxyShortcut: 'X' },
    { triggerTunShortcut: 'X' },
    { ruleModeShortcut: 'X' },
    { globalModeShortcut: 'X' },
    { restartAppShortcut: 'X' },
    { quitWithoutCoreShortcut: 'X' }
  ])('keeps Electron for %o', (config) => {
    expect(canUseStatus({ ...service, ...config }, manual)).toBe(false)
  })
})

function mockChild() {
  return Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    pid: 42,
    exitCode: null as number | null,
    signalCode: null,
    kill: vi.fn(),
    unref: vi.fn()
  })
}

describe('native menu handoff', () => {
  const host = process
  const resources = '/fixture with spaces/Contents/Resources'
  let child: ReturnType<typeof mockChild>

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'process',
      Object.create(host, {
        platform: { value: 'darwin' },
        resourcesPath: { value: resources }
      })
    )
    app.isPackaged = true
    child = mockChild()
    spawn.mockReset().mockReturnValue(child)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('never launches in development or on other platforms', async () => {
    app.isPackaged = false
    expect(await startStatusHelper('ru-RU')).toBeNull()
    app.isPackaged = true
    vi.stubGlobal('process', Object.create(host, { platform: { value: 'linux' } }))
    expect(await startStatusHelper('en-US')).toBeNull()
    expect(spawn).not.toHaveBeenCalled()
  })

  it('accepts a split ready line, releases the pipe and supports cancellation exactly once', async () => {
    const pending = startStatusHelper('ru-RU')
    expect(spawn).toHaveBeenCalledWith(
      join(resources, 'files', 'koala-status'),
      [String(process.pid), process.execPath, 'ru-RU'],
      { detached: true, stdio: ['ignore', 'pipe', 'ignore'] }
    )
    child.stdout.write('REA')
    expect(child.unref).not.toHaveBeenCalled()
    child.stdout.write('DY\n')
    const handle = await pending
    expect(handle).not.toBeNull()
    expect(child.unref).toHaveBeenCalledOnce()
    expect(child.stdout.destroyed).toBe(true)
    await vi.advanceTimersByTimeAsync(4000)
    expect(child.kill).not.toHaveBeenCalled()
    handle?.cancel()
    handle?.cancel()
    expect(child.kill).toHaveBeenCalledOnce()
  })

  it('requires an actual newline and times out after four seconds', async () => {
    const pending = startStatusHelper('en-US')
    child.stdout.write('READY')
    await vi.advanceTimersByTimeAsync(3999)
    expect(child.kill).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(await pending).toBeNull()
    expect(child.kill).toHaveBeenCalledOnce()
  })

  it.each(['invalid', 'eof', 'pipe', 'child', 'exit', 'throw'])(
    'falls back on %s',
    async (event) => {
      if (event === 'throw')
        spawn.mockImplementationOnce(() => {
          throw new Error('spawn failed')
        })
      const pending = startStatusHelper('en-US')
      if (event === 'invalid') child.stdout.write('READY\\n')
      if (event === 'eof') child.stdout.emit('end')
      if (event === 'pipe') child.stdout.emit('error', new Error('read failed'))
      if (event === 'child') child.emit('error', new Error('missing binary'))
      if (event === 'exit') {
        child.exitCode = 1
        child.emit('exit', 1)
      }
      expect(await pending).toBeNull()
      expect(vi.getTimerCount()).toBe(0)
      if (event === 'exit' || event === 'throw') expect(child.kill).not.toHaveBeenCalled()
      else expect(child.kill).toHaveBeenCalledOnce()
    }
  )
})
