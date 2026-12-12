import { expect, it, vi } from 'vitest'
import { getMixedPort, resolvePorts } from '../src/main/config/ports'

vi.mock('../src/main/config/app', () => ({ getAppConfig: async () => ({}) }))
vi.mock('../src/main/config/profileStore', () => ({
  getProfileConfig: async () => ({ current: 'local' }),
  getProfile: async (id: string) => ({ 'mixed-port': id === 'local' ? 9000 : 9001 })
}))
vi.mock('../src/main/config/mihomoStore', () => ({
  getControledMihomoConfig: async () => ({ 'mixed-port': 7890 })
}))

it('reads the current profile port without loading the core or window', async () => {
  expect(await getMixedPort()).toBe(9000)
})

it('respects explicit overrides and invalid profile ports independently', () => {
  const ports = resolvePorts(
    { 'mixed-port': 9000, port: 65536, 'socks-port': 1080 },
    { 'mixed-port': 0, port: 7891, 'socks-port': 7892 },
    ['mixed-port']
  )
  expect(ports['mixed-port']).toEqual({ value: 0, profileValue: 9000, fromProfile: false })
  expect(ports.port).toEqual({ value: 7891, profileValue: undefined, fromProfile: false })
  expect(ports['socks-port']).toEqual({ value: 1080, profileValue: 1080, fromProfile: true })
})
