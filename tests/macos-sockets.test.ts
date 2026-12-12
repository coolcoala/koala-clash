import { afterEach, expect, it, vi } from 'vitest'
import { mihomoIpcPath, serviceIpcPath } from '../src/main/utils/dirs'

const { stat, config } = vi.hoisted(() => ({
  stat: vi.fn(),
  config: vi.fn(() => ({ core: 'mihomo' }))
}))
vi.mock('electron', () => ({ app: { getPath: () => '/fixture', getAppPath: () => '/fixture' } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: false } }))
vi.mock('../src/main/config/app', () => ({ getAppConfigSync: config }))
vi.mock('fs', async (original) => ({
  ...(await original<typeof import('fs')>()),
  lstatSync: stat
}))

const host = process
function asUser(platform: NodeJS.Platform, uid: number): void {
  vi.stubGlobal(
    'process',
    Object.create(host, {
      platform: { value: platform },
      getuid: { value: platform === 'win32' ? undefined : () => uid }
    })
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it.each([
  [0o6755, 'koala-clash-mihomo-api'],
  [0o755, 'koala-clash-mihomo-api-noperm']
] as const)('isolates macOS accounts for mode %i', (mode, name) => {
  stat.mockReturnValue({ mode })
  asUser('darwin', 501)
  const first = mihomoIpcPath()
  expect(mihomoIpcPath()).toBe(first)
  asUser('darwin', 502)
  const second = mihomoIpcPath()
  expect(second).not.toBe(first)
  expect(first).toBe(`/tmp/${name}-501.sock`)
  expect(second).toBe(`/tmp/${name}-502.sock`)
  expect(serviceIpcPath()).toBe('/var/run/koala-clash-service.sock')
})

it('keeps the real uid, including zero, when the configured core is missing', () => {
  stat.mockImplementation(() => {
    throw new Error('ENOENT')
  })
  asUser('darwin', 0)
  expect(mihomoIpcPath()).toBe('/tmp/koala-clash-mihomo-api-noperm-0.sock')
})

it('uses the same user scope for the alpha build', () => {
  asUser('darwin', 503)
  config.mockReturnValueOnce({ core: 'mihomo-alpha' })
  stat.mockReturnValue({ mode: 0o4755 })
  expect(mihomoIpcPath()).toBe('/tmp/koala-clash-mihomo-api-503.sock')
  expect(stat).toHaveBeenCalledWith(expect.stringContaining('mihomo-alpha'))
})

it('preserves both Linux socket names', () => {
  asUser('linux', 501)
  stat.mockReturnValue({ mode: 0o4755 })
  expect(mihomoIpcPath()).toBe('/tmp/koala-clash-mihomo-api.sock')
  stat.mockReturnValue({ mode: 0o755 })
  expect(mihomoIpcPath()).toBe('/tmp/koala-clash-mihomo-api-noperm.sock')
})

it('uses the Windows named pipe without looking up a Unix uid or core permissions', () => {
  asUser('win32', 501)
  expect(mihomoIpcPath()).toBe(String.raw`\\.\pipe\Koala-Clash\mihomo`)
  expect(stat).not.toHaveBeenCalled()
  expect(config).not.toHaveBeenCalled()
})
