import { afterEach, expect, it, vi } from 'vitest'
import { isConnectionSwitchBlocked, setConnectionEnabled } from '@renderer/utils/connection'

const { reload, triggerSysProxy } = vi.hoisted(() => ({ reload: vi.fn(), triggerSysProxy: vi.fn() }))
vi.mock('@renderer/utils/ipc', () => ({
  mihomoHotReloadConfig: reload,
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
  expect(reload).toHaveBeenCalledOnce()
  expect(triggerSysProxy).not.toHaveBeenCalled()
})

it('allows switching off an active TUN', async () => {
  const deps = fixture('elevated')
  await setConnectionEnabled(false, { ...deps, controledMihomoConfig: { tun: { enable: true } } })
  expect(deps.patchControledMihomoConfig).toHaveBeenCalledWith({ tun: { enable: false } })
  expect(reload).toHaveBeenCalledOnce()
})

it('never changes the system proxy when the mixed port is closed', async () => {
  const deps = fixture('elevated')
  deps.appConfig.mainSwitchMode = 'sysproxy'
  deps.appConfig.sysProxy = { enable: true, mode: 'manual' }
  expect(isConnectionSwitchBlocked(deps.appConfig, 0)).toBe(true)
  await setConnectionEnabled(true, { ...deps, mixedPort: 0 })
  expect(triggerSysProxy).not.toHaveBeenCalled()
  expect(deps.patchAppConfig).not.toHaveBeenCalled()
  expect(reload).not.toHaveBeenCalled()
})
