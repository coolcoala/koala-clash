import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readStatusSession } from '../src/main/core/statusSession'

// Keep the real session file and service identity checks. No OS service or UI runs here.
let directory: string
const { start, stop, status, config, yaml } = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  status: vi.fn(),
  config: vi.fn(),
  yaml: vi.fn()
}))
vi.mock('electron', () => ({ app: { isPackaged: true }, ipcMain: { emit: vi.fn() } }))
vi.mock('../src/main/utils/dirs', () => ({
  dataDir: () => directory,
  logPath: () => join(directory, 'test.log'),
  mihomoCorePath: () => join(directory, 'service-only'),
  bundledCorePath: () => join(directory, 'service-only'),
  mihomoWorkDir: () => directory
}))
vi.mock('../src/main/windowState', () => ({ mainWindow: null }))
vi.mock('../src/main/config/app', () => ({ getAppConfig: config }))
vi.mock('../src/main/config/profileStore', () => ({ getProfileConfig: async () => ({}) }))
vi.mock('../src/main/config/controledMihomo', () => ({
  getControledMihomoConfig: async () => ({})
}))
vi.mock('../src/main/core/factory', () => ({ generateProfile: async () => ({ logLevel: 'info' }) }))
vi.mock('../src/main/core/runtimeConfig', () => ({ getRuntimeConfigStr: yaml }))
vi.mock('../src/main/core/alphaCore', () => ({}))
vi.mock('../src/main/service/api', () => ({
  test: vi.fn(),
  startCore: start,
  stopCore: stop,
  getCoreStatus: status,
  serviceCoreEvents: { start: vi.fn(), stop: vi.fn() }
}))
vi.mock('../src/main/service/manager', () => ({}))
vi.mock('../src/main/sys/dns', () => ({ recoverDNS: vi.fn() }))
vi.mock('../src/main/sys/sysproxy', () => ({}))
vi.mock('../src/main/core/mihomoApi', () => ({
  getAxios: async () => ({}),
  setControllerViaService: vi.fn(),
  applyLogLevel: async () => {},
  startMihomoTraffic: vi.fn(),
  startMihomoConnections: vi.fn(),
  startMihomoLogs: vi.fn(),
  stopMihomoConnections: vi.fn(),
  stopMihomoLogs: vi.fn(),
  stopMihomoTraffic: vi.fn()
}))

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'koala-status-'))
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'darwin' } }))
  vi.resetModules()
  status.mockResolvedValue({ pid: 45, start_time: '2026-01-01' })
  config.mockResolvedValue({ corePermissionMode: 'service', core: 'mihomo' })
  yaml.mockResolvedValue('mode: rule')
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  await rm(directory, { recursive: true, force: true })
})

async function park() {
  const manager = await import('../src/main/core/manager')
  await manager.startCore()
  expect(await manager.parkForStatus(() => true)).toBe(true)
  expect(await readStatusSession(directory)).toMatchObject({ core: 'mihomo', pid: 45 })
  start.mockClear()
  stop.mockClear()
  vi.resetModules()
}

it('reconnects to the same service process on wake without interrupting it', async () => {
  await park()
  const manager = await import('../src/main/core/manager')
  await manager.startCore()
  expect(start).not.toHaveBeenCalled()
  expect(stop).not.toHaveBeenCalled()
  expect(await readStatusSession(directory)).toBeUndefined()
})

it.each(['core', 'profile', 'process'])(
  'does not reuse the running service after a %s change',
  async (change) => {
    await park()
    if (change === 'core')
      config.mockResolvedValue({ corePermissionMode: 'service', core: 'mihomo-alpha' })
    if (change === 'profile') yaml.mockResolvedValue('mode: direct')
    if (change === 'process') status.mockResolvedValue({ pid: 45, start_time: '2026-02-01' })
    const manager = await import('../src/main/core/manager')
    await manager.startCore()
    expect(stop).toHaveBeenCalledOnce()
    expect(start).toHaveBeenCalledExactlyOnceWith({
      core: change === 'core' ? 'mihomo-alpha' : 'mihomo',
      args: ['-d', directory],
      max_log_file_size_mb: 20
    })
  }
)

it('cancels the handoff when the window is reopened', async () => {
  const manager = await import('../src/main/core/manager')
  await manager.startCore()
  const hidden = vi.fn().mockReturnValueOnce(true).mockReturnValue(false)
  expect(await manager.parkForStatus(hidden)).toBe(false)
  expect(await readStatusSession(directory)).toBeUndefined()
})
