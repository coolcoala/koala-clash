import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// An alpha core downloaded by the app before 1.7.0 sits in the user's data directory, which the
// service never runs a core from. No OS service or UI runs here.
let directory: string
let appConfig: Partial<AppConfig>
const { start, installed, update, upgrade, localCores, notify, patch } = vi.hoisted(() => ({
  start: vi.fn(),
  installed: vi.fn(),
  update: vi.fn(),
  upgrade: vi.fn(),
  localCores: vi.fn(),
  notify: vi.fn(),
  patch: vi.fn()
}))
vi.mock('electron', () => ({
  app: { isPackaged: true },
  ipcMain: { emit: vi.fn() },
  Notification: class {
    show = notify
  }
}))
vi.mock('../src/main/utils/dirs', () => ({
  dataDir: () => directory,
  logPath: () => join(directory, 'test.log'),
  mihomoCorePath: () => join(directory, 'app-download'),
  bundledCorePath: () => join(directory, 'not-bundled'),
  mihomoWorkDir: () => directory,
  installedCores: localCores
}))
vi.mock('../src/main/windowState', () => ({ mainWindow: null }))
vi.mock('../src/main/config/app', () => ({
  getAppConfig: async () => appConfig,
  patchAppConfig: patch
}))
vi.mock('../src/main/config/profileStore', () => ({ getProfileConfig: async () => ({}) }))
vi.mock('../src/main/config/controledMihomo', () => ({
  getControledMihomoConfig: async () => ({})
}))
vi.mock('../src/main/core/factory', () => ({ generateProfile: async () => ({ logLevel: 'info' }) }))
vi.mock('../src/main/core/runtimeConfig', () => ({
  getRuntimeConfig: async () => ({ 'mixed-port': 7890 }),
  getRuntimeConfigStr: async () => 'mode: rule'
}))
vi.mock('../src/main/core/alphaCore', () => ({}))
vi.mock('../src/main/service/api', () => ({
  test: vi.fn(),
  startCore: start,
  stopCore: vi.fn(),
  getCoreStatus: vi.fn(),
  getInstalledCores: installed,
  updateCore: update,
  isServiceUnavailableError: (error: { unavailable?: boolean }) => error?.unavailable === true,
  serviceCoreEvents: { start: vi.fn(), stop: vi.fn() }
}))
vi.mock('../src/main/service/manager', () => ({}))
vi.mock('../src/main/sys/dns', () => ({ recoverDNS: vi.fn() }))
vi.mock('../src/main/sys/sysproxy', () => ({}))
vi.mock('../src/main/core/mihomoApi', () => ({
  getAxios: async () => ({}),
  setControllerViaService: vi.fn(),
  applyLogLevel: async () => {},
  mihomoUpgrade: upgrade,
  startMihomoTraffic: vi.fn(),
  startMihomoConnections: vi.fn(),
  startMihomoLogs: vi.fn(),
  stopMihomoConnections: vi.fn(),
  stopMihomoLogs: vi.fn(),
  stopMihomoTraffic: vi.fn()
}))

const notInstalled = new Error('core mihomo-alpha is not installed')
const stableOnly = { mihomo: { version: 'v1.19.35', source: 'bundled' } }

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'koala-alpha-'))
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'linux' } }))
  vi.resetModules()
  appConfig = { corePermissionMode: 'service', core: 'mihomo-alpha' }
  patch.mockImplementation(async (value: Partial<AppConfig>) => {
    appConfig = { ...appConfig, ...value }
  })
  start.mockResolvedValue({})
  update.mockReset()
  installed.mockResolvedValue(stableOnly)
  localCores.mockReturnValue(['mihomo', 'mihomo-alpha'])
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  await rm(directory, { recursive: true, force: true })
})

const startedCores = (): string[] => start.mock.calls.map(([profile]) => profile.core)

async function startWithoutAlpha(): Promise<typeof import('../src/main/core/manager')> {
  start.mockRejectedValueOnce(notInstalled)
  const manager = await import('../src/main/core/manager')
  await manager.startCore()
  expect(startedCores()).toEqual(['mihomo-alpha', 'mihomo'])
  expect(manager.isAlphaFetching()).toBe(true)
  return manager
}

it('runs the stable core while fetching the alpha one through it, then the alpha one', async () => {
  update.mockResolvedValue({ core: 'mihomo-alpha', version: 'alpha-2', updated: true })
  const manager = await startWithoutAlpha()
  await vi.waitFor(() => expect(manager.isAlphaFetching()).toBe(false))
  expect(update).toHaveBeenCalledExactlyOnceWith('mihomo-alpha', 7890)
  expect(startedCores()).toEqual(['mihomo-alpha', 'mihomo', 'mihomo-alpha'])
  expect(patch).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it('keeps the stable core when the alpha one cannot be fetched', async () => {
  update.mockRejectedValue(new Error('dial tcp: i/o timeout'))
  const manager = await startWithoutAlpha()
  await vi.waitFor(() => expect(manager.isAlphaFetching()).toBe(false))
  expect(startedCores()).toEqual(['mihomo-alpha', 'mihomo'])
  expect(patch).toHaveBeenCalledExactlyOnceWith({ core: 'mihomo' })
  expect(notify).toHaveBeenCalledOnce()
})

it('leaves the core alone when the user picks another one during the fetch', async () => {
  let fetched = (): void => {}
  update.mockReturnValue(new Promise((resolve) => (fetched = () => resolve({ updated: true }))))
  const manager = await startWithoutAlpha()
  appConfig.core = 'mihomo'
  fetched()
  await vi.waitFor(() => expect(manager.isAlphaFetching()).toBe(false))
  expect(startedCores()).toEqual(['mihomo-alpha', 'mihomo'])
  expect(patch).not.toHaveBeenCalled()
})

it('fetches the alpha core once when the stable one restarts meanwhile', async () => {
  update.mockReturnValue(new Promise(() => {}))
  const manager = await startWithoutAlpha()
  start.mockRejectedValueOnce(notInstalled)
  await manager.restartCore()
  expect(startedCores()).toEqual(['mihomo-alpha', 'mihomo', 'mihomo-alpha', 'mihomo'])
  expect(update).toHaveBeenCalledOnce()
})

it('reports a failed alpha core the service has', async () => {
  start.mockRejectedValueOnce(new Error('exit status 1'))
  installed.mockResolvedValue({
    ...stableOnly,
    'mihomo-alpha': { version: 'alpha-1', source: 'downloaded' }
  })
  const manager = await import('../src/main/core/manager')
  await expect(manager.startCore()).rejects.toThrow('exit status 1')
  expect(start).toHaveBeenCalledOnce()
  expect(update).not.toHaveBeenCalled()
  expect(patch).not.toHaveBeenCalled()
})

it("lists the service's cores, not the app's own alpha download", async () => {
  const manager = await import('../src/main/core/manager')
  expect(await manager.listInstalledCores()).toEqual(['mihomo'])
  installed.mockRejectedValue({ unavailable: true })
  expect(await manager.listInstalledCores()).toEqual(['mihomo', 'mihomo-alpha'])
})

it('has the service fetch a core it could not start, directly', async () => {
  update.mockResolvedValue({ core: 'mihomo-alpha', version: 'alpha-2', updated: true })
  const manager = await import('../src/main/core/manager')
  await manager.upgradeCore()
  expect(update).toHaveBeenCalledExactlyOnceWith('mihomo-alpha', 0)
  expect(upgrade).not.toHaveBeenCalled()
  expect(start).toHaveBeenCalledOnce()
})

it('fetches through the running core', async () => {
  appConfig.core = 'mihomo'
  update.mockResolvedValue({ core: 'mihomo', version: 'v1.19.35', updated: false })
  const manager = await import('../src/main/core/manager')
  await manager.startCore()
  await expect(manager.upgradeCore()).rejects.toThrow('already using latest version')
  expect(update).toHaveBeenCalledExactlyOnceWith('mihomo', 7890)
})

it('leaves a core running without the service to update itself', async () => {
  update.mockRejectedValue({ unavailable: true })
  const manager = await import('../src/main/core/manager')
  await manager.upgradeCore()
  expect(upgrade).toHaveBeenCalledOnce()
})
