import { afterEach, expect, it, vi } from 'vitest'
import { patchControledMihomoConfig } from '../src/main/config/controledMihomo'

const { patchMihomoConfig, ports } = vi.hoisted(() => ({
  patchMihomoConfig: vi.fn(),
  ports: { port: 0, 'socks-port': 0, 'redir-port': 0, 'tproxy-port': 0, 'mixed-port': 7890 }
}))
vi.mock('../src/main/core/factory', () => ({
  generateProfile: async () => ({ logLevel: 'info', ports })
}))
vi.mock('../src/main/core/mihomoApi', () => ({ patchMihomoConfig, applyLogLevel: vi.fn() }))
vi.mock('../src/main/config/mihomoStore', () => ({ getControledMihomoConfig: async () => ({}) }))
vi.mock('../src/main/config/app', () => ({}))
vi.mock('../src/main/config/profileStore', () => ({}))
vi.mock('../src/main/sys/dns', () => ({
  setPublicDNS: vi.fn(async () => {}),
  recoverDNS: vi.fn(async () => {})
}))
vi.mock('../src/main/utils/dirs', () => ({ controledMihomoConfigPath: () => 'mihomo.yaml' }))
vi.mock('fs/promises', () => ({ writeFile: vi.fn() }))

afterEach(() => {
  patchMihomoConfig.mockReset()
})

it('switches TUN together with the ports of the new config', async () => {
  await patchControledMihomoConfig({ tun: { enable: true } as MihomoTunConfig })
  expect(patchMihomoConfig).toHaveBeenCalledExactlyOnceWith({ tun: { enable: true }, ...ports })
})

it('sends the port the config got, not the one asked for', async () => {
  await patchControledMihomoConfig({ 'mixed-port': 7999, port: 8080 })
  expect(patchMihomoConfig).toHaveBeenCalledExactlyOnceWith(ports)
})

it('leaves the ports alone for other settings', async () => {
  await patchControledMihomoConfig({ mode: 'global' })
  expect(patchMihomoConfig).toHaveBeenCalledExactlyOnceWith({ mode: 'global' })
})
