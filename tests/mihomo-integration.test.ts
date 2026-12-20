import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { expect, it, vi } from 'vitest'
import { startCore, stopCore, parkForStatus } from '../src/main/core/manager'
import {
  mihomoApplyPorts,
  mihomoHotReloadConfig,
  mihomoVersion,
  mihomoProxies,
  mihomoRules,
  mihomoConfig,
  setMihomoConnectionsWanted
} from '../src/main/core/mihomoApi'
import { getCoreState } from '../src/main/core/status'
import { patchControledMihomoConfig } from '../src/main/config/controledMihomo'
import { defaultControledMihomoConfig } from '../src/main/utils/template'

let folder: string
const binary = resolve('extra/sidecar', process.platform === 'win32' ? 'mihomo.exe' : 'mihomo')
const input = { ...defaultControledMihomoConfig, secret: 'koala-fixture-only' }
const { messages, appConfig } = vi.hoisted(() => ({
  messages: vi.fn(),
  appConfig: { proxyMode: false }
}))
vi.mock('electron', () => ({
  app: { isPackaged: false },
  ipcMain: { emit: vi.fn() },
  net: { isOnline: () => false }
}))
vi.mock('../src/main/utils/dirs', () => ({
  dataDir: () => folder,
  controledMihomoConfigPath: () => join(folder, 'mihomo.yaml'),
  logPath: () => join(folder, 'test.log'),
  mihomoCorePath: () => binary,
  mihomoIpcPath: () =>
    process.platform === 'win32'
      ? '\\\\.\\pipe\\koala-test-' + process.pid
      : '/tmp/koala-mihomo-test-' + process.pid + '.sock',
  mihomoWorkDir: () => folder,
  mihomoWorkConfigPath: () => join(folder, 'config.yaml'),
  mihomoTestDir: () => join(folder, 'test'),
  rulePath: () => join(folder, 'rules.yaml')
}))
vi.mock('../src/main/windowState', () => ({ mainWindow: null, customTrayWindow: null, tray: null }))
vi.mock('../src/main/utils/safeSend', () => ({ safeSend: messages }))
vi.mock('../src/main/service/manager', () => ({}))
vi.mock('../src/main/service/api', () => ({}))
vi.mock('../src/main/config/app', () => ({ getAppConfig: async () => appConfig }))
vi.mock('../src/main/config/mihomoStore', () => ({ getControledMihomoConfig: async () => input }))
vi.mock('../src/main/config/profileStore', () => ({
  getProfileConfig: async () => ({ current: 'test' }),
  // A plain synthetic Vision + smux entry reproduces the incompatibility that
  // prompted the rollback. No test request selects it or leaves this machine.
  getProfileStr: async () => `dns: { enable: false }
proxies:
  - name: fixture-vision
    type: vless
    server: 127.0.0.1
    port: 443
    uuid: 11111111-1111-4111-8111-111111111111
    tls: true
    flow: xtls-rprx-vision
    smux: { enabled: true, protocol: smux }
rules: ["MATCH,DIRECT"]
`
}))
vi.mock('../src/main/sys/dns', () => ({ recoverDNS: vi.fn(), setPublicDNS: vi.fn() }))
vi.mock('../src/main/sys/sysproxy', () => ({}))
vi.mock('../src/main/core/alphaCore', () => ({}))

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as { port: number }
  await new Promise((done) => server.close(done))
  return port
}

it.runIf(existsSync(binary))(
  'runs the bundled Mihomo core on isolated IPC, reloads rules and stops',
  async () => {
    folder = await mkdtemp(join(tmpdir(), 'koala-mihomo-'))
    await mkdir(join(folder, 'test'))
    try {
      await Promise.all(await startCore())
      expect(getCoreState().status).toBe('running')
      expect((await mihomoVersion()).version).toBe('v1.19.35')
      expect((await mihomoProxies()).proxies['fixture-vision']).toBeDefined()
      expect(await parkForStatus(() => true)).toBe(false)
      expect((await mihomoConfig()).mode).toBe('rule')
      // Ports change by PATCH, without a reload: closed while nothing is connected
      const port = await freePort()
      expect((await mihomoConfig())['mixed-port']).toBe(0)
      await patchControledMihomoConfig({ 'mixed-port': port })
      expect((await mihomoConfig())['mixed-port']).toBe(0)
      appConfig.proxyMode = true
      await mihomoApplyPorts()
      expect((await mihomoConfig())['mixed-port']).toBe(port)
      appConfig.proxyMode = false
      await patchControledMihomoConfig({ tun: { enable: false } as MihomoTunConfig })
      expect((await mihomoConfig())['mixed-port']).toBe(0)
      expect((await mihomoConfig()).tun.enable).toBe(false)
      await setMihomoConnectionsWanted(true)
      await vi.waitFor(
        () => {
          expect(messages.mock.calls.some(([, channel]) => channel === 'mihomoConnections')).toBe(
            true
          )
          expect(messages.mock.calls.some(([, channel]) => channel === 'mihomoTraffic')).toBe(true)
        },
        { timeout: 5000 }
      )
      await writeFile(join(folder, 'rules.yaml'), 'prepend: ["DOMAIN,example.org,REJECT"]\n')
      await mihomoHotReloadConfig()
      expect((await mihomoVersion()).meta).toBe(true)
      expect((await mihomoRules()).rules.some((row) => row.payload === 'example.org')).toBe(true)
    } finally {
      await setMihomoConnectionsWanted(false)
      await stopCore()
      await rm(folder, { recursive: true, force: true })
    }
    expect(getCoreState().status).toBe('stopped')
  },
  75000
)
