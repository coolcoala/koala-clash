import { controledMihomoConfigPath } from '../utils/dirs'
import { writeFile } from 'fs/promises'
import { stringifyYaml } from '../utils/yaml'
import { generateProfile } from '../core/factory'
import { getControledMihomoConfig } from './mihomoStore'
import { PORT_KEYS } from './ports'
import { setPublicDNS, recoverDNS } from '../sys/dns'
import { patchMihomoConfig, applyLogLevel } from '../core/mihomoApi'
import { deepMerge } from '../utils/merge'

export { getControledMihomoConfig } from './mihomoStore'

// Older versions also kept DNS, sniffer, TUN and other core settings here, overriding the
// profile with them; the profile is now their only source
const LEGACY_KEYS = [
  'dns',
  'hosts',
  'sniffer',
  'profile',
  'find-process-mode',
  'interface-name',
  'unified-delay',
  'tcp-concurrent',
  'disable-keep-alive',
  'keep-alive-idle',
  'keep-alive-interval',
  'global-client-fingerprint'
]

export async function removeLegacyControledMihomoKeys(): Promise<void> {
  const controledMihomoConfig = await getControledMihomoConfig()
  const config = controledMihomoConfig as Record<string, unknown>
  const staleKeys = LEGACY_KEYS.filter((key) => key in config)
  const tun = controledMihomoConfig.tun
  const staleTun = !!tun && Object.keys(tun).some((key) => key !== 'enable')
  if (!staleKeys.length && !staleTun) return
  for (const key of staleKeys) delete config[key]
  if (staleTun) controledMihomoConfig.tun = { enable: tun?.enable ?? false }
  await writeFile(controledMihomoConfigPath(), stringifyYaml(controledMihomoConfig), 'utf-8')
}

export async function patchControledMihomoConfig(patch: Partial<MihomoConfig>): Promise<void> {
  const controledMihomoConfig = await getControledMihomoConfig()
  const previousTunEnabled = controledMihomoConfig.tun?.enable ?? false
  const patchToMerge = JSON.parse(JSON.stringify(patch)) as Partial<MihomoConfig>
  deepMerge(controledMihomoConfig, patchToMerge)
  const { logLevel, ports } = await generateProfile()
  await writeFile(controledMihomoConfigPath(), stringifyYaml(controledMihomoConfig), 'utf-8')

  const currentTunEnabled = controledMihomoConfig.tun?.enable ?? false
  if (currentTunEnabled !== previousTunEnabled) {
    if (currentTunEnabled) {
      await setPublicDNS().catch(() => {})
    } else {
      await recoverDNS().catch(() => {})
    }
  }

  try {
    const { 'log-level': patchedLogLevel, ...rest } = patch as Partial<ControllerConfigs>
    // The ports are open only while TUN or the system proxy is on. A patch that switches TUN or
    // sets a port carries the ones just written to the config, so the core needs no full reload,
    // which would also reset the fake-ip pool
    const setsPorts = 'tun' in rest || PORT_KEYS.some((key) => key in rest)
    if (Object.keys(rest).length) await patchMihomoConfig(setsPorts ? { ...rest, ...ports } : rest)
    if (patchedLogLevel !== undefined) await applyLogLevel(logLevel)
  } catch {
    // running core may not be ready; changes will apply on next restart/reload
  }
}
