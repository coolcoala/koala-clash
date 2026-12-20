import { expect, it, vi } from 'vitest'
import { generateProfile } from '../src/main/core/factory'
import {
  getCurrentProfileStr,
  getRawProfileStr,
  getRuntimeConfig,
  getRuntimeConfigStr,
  getSkippedRules
} from '../src/main/core/runtimeConfig'

const { readSource, write, appConfig } = vi.hoisted(() => ({
  readSource: vi.fn(),
  write: vi.fn(),
  appConfig: vi.fn(async () => ({}))
}))
vi.mock('../src/main/config/profileStore', () => ({
  getProfileConfig: async () => ({ current: 'test' }),
  getProfileStr: readSource
}))
vi.mock('../src/main/config/app', () => ({ getAppConfig: appConfig }))
vi.mock('../src/main/sys/sysproxy', () => ({}))
vi.mock('../src/main/config/mihomoStore', () => ({
  getControledMihomoConfig: async () => ({})
}))
vi.mock('../src/main/utils/dirs', () => ({
  rulePath: () => 'no-test-rules',
  mihomoWorkConfigPath: () => 'test.yaml'
}))
vi.mock('../src/main/utils/geo', () => ({}))
vi.mock('fs', () => ({ existsSync: () => false }))
vi.mock('fs/promises', () => ({ writeFile: write }))

it('serializes builds, reads each input once and publishes only complete writes', async () => {
  const release = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  write.mockImplementationOnce(() => {
    started.resolve()
    return release.promise
  })
  readSource.mockResolvedValueOnce('mode: direct\n').mockResolvedValueOnce('mode: global\n')
  const first = generateProfile()
  await started.promise
  const second = generateProfile()
  await Promise.resolve()
  expect(readSource).toHaveBeenCalledTimes(1)
  expect(await getRuntimeConfig()).toBeUndefined()
  release.resolve()
  await Promise.all([first, second])
  expect(write).toHaveBeenCalledTimes(2)
  expect(readSource).toHaveBeenCalledTimes(2)
  expect(await getRuntimeConfigStr()).toBe(write.mock.calls[1][1])
  expect((await getRuntimeConfig())?.mode).toBe('global')
  expect(await getRawProfileStr()).toBe('mode: global\n')
  expect(await getCurrentProfileStr()).toBe('mode: global\n')
  const lastRules = getSkippedRules()
  write.mockRejectedValueOnce(new Error('disk full'))
  readSource.mockResolvedValue('mode: direct\n')
  await expect(generateProfile()).rejects.toThrow('disk full')
  expect(await getRuntimeConfigStr()).toBe(write.mock.calls[1][1])
  expect(await getRawProfileStr()).toBe('mode: global\n')
  expect(getSkippedRules()).toBe(lastRules)
  await generateProfile()
  expect((await getRuntimeConfig())?.mode).toBe('direct')
})

it('returns the ports the core listens on, all closed while nothing is connected', async () => {
  const closed = { port: 0, 'socks-port': 0, 'redir-port': 0, 'tproxy-port': 0, 'mixed-port': 0 }
  readSource.mockResolvedValue('mixed-port: 7890\nsocks-port: 99999\n')
  expect((await generateProfile()).ports).toEqual(closed)
  appConfig.mockResolvedValueOnce({ proxyMode: true })
  expect((await generateProfile()).ports).toEqual({ ...closed, 'mixed-port': 7890 })
})
