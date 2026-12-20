import { afterEach, expect, it, vi } from 'vitest'
import { isConnectionSwitchBlocked, setConnectionEnabled } from '@renderer/utils/connection'

const { applyPorts, triggerSysProxy } = vi.hoisted(() => ({
  applyPorts: vi.fn(),
  triggerSysProxy: vi.fn()
}))
vi.mock('@renderer/utils/ipc', () => ({
  mihomoApplyPorts: applyPorts,
  triggerSysProxy,
  updateTrayIcon: vi.fn()
}))

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

function fixture(mode: AppConfig['corePermissionMode']) {
  vi.stubGlobal('window', { electron: { ipcRenderer: { send: vi.fn() } } })
  return {
    appConfig: { mainSwitchMode: 'tun', corePermissionMode: mode } as AppConfig,
    mixedPort: 7890,
    patchAppConfig: vi.fn(),
    patchControledMihomoConfig: vi.fn()
  }
}

it.each(['elevated', 'service'] as const)('supports Mihomo TUN in %s mode', async (mode) => {
  const deps = fixture(mode)
  await setConnectionEnabled(true, deps)
  expect(deps.patchControledMihomoConfig).toHaveBeenCalledWith({ tun: { enable: true } })
  expect(applyPorts).not.toHaveBeenCalled()
  expect(triggerSysProxy).not.toHaveBeenCalled()
})

it('allows switching off an active TUN', async () => {
  const deps = fixture('elevated')
  await setConnectionEnabled(false, { ...deps, controledMihomoConfig: { tun: { enable: true } } })
  expect(deps.patchControledMihomoConfig).toHaveBeenCalledWith({ tun: { enable: false } })
  expect(applyPorts).not.toHaveBeenCalled()
})

it('closes the ports once when the system proxy mode goes off with TUN', async () => {
  const deps = fixture('elevated')
  deps.appConfig.proxyMode = true
  await setConnectionEnabled(false, { ...deps, controledMihomoConfig: { tun: { enable: true } } })
  expect(deps.patchControledMihomoConfig).toHaveBeenCalledWith({ tun: { enable: false } })
  expect(deps.patchAppConfig).toHaveBeenCalledWith({ proxyMode: false })
  expect(applyPorts).toHaveBeenCalledOnce()
})

it('opens the ports before pointing the system proxy at them', async () => {
  const deps = fixture('elevated')
  deps.appConfig.mainSwitchMode = 'sysproxy'
  await setConnectionEnabled(true, deps)
  expect(deps.patchAppConfig).toHaveBeenCalledWith({ proxyMode: true })
  expect(applyPorts.mock.invocationCallOrder[0]).toBeLessThan(
    triggerSysProxy.mock.invocationCallOrder[0]
  )
})

it('leaves the system proxy alone when the core cannot open the ports', async () => {
  const deps = fixture('elevated')
  deps.appConfig.mainSwitchMode = 'sysproxy'
  applyPorts.mockRejectedValueOnce(new Error('core is not running'))
  await expect(setConnectionEnabled(true, deps)).rejects.toThrow('core is not running')
  expect(triggerSysProxy).not.toHaveBeenCalled()
})

it('never changes the system proxy when the mixed port is closed', async () => {
  const deps = fixture('elevated')
  deps.appConfig.mainSwitchMode = 'sysproxy'
  deps.appConfig.sysProxy = { enable: true, mode: 'manual' }
  expect(isConnectionSwitchBlocked(deps.appConfig, 0)).toBe(true)
  await setConnectionEnabled(true, { ...deps, mixedPort: 0 })
  expect(triggerSysProxy).not.toHaveBeenCalled()
  expect(deps.patchAppConfig).not.toHaveBeenCalled()
  expect(applyPorts).not.toHaveBeenCalled()
})
