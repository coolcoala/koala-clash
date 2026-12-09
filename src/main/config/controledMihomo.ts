import { controledMihomoConfigPath } from '../utils/dirs'
import { readFile, writeFile } from 'fs/promises'
import { parseYaml, stringifyYaml } from '../utils/yaml'
import { generateProfile } from '../core/factory'
import { defaultControledMihomoConfig } from '../utils/template'
import { deepMerge } from '../utils/merge'

let controledMihomoConfig: Partial<MihomoConfig> // mihomo.yaml

export async function getControledMihomoConfig(force = false): Promise<Partial<MihomoConfig>> {
  if (force || !controledMihomoConfig) {
    const data = await readFile(controledMihomoConfigPath(), 'utf-8')
    controledMihomoConfig = parseYaml<Partial<MihomoConfig>>(data) || defaultControledMihomoConfig
  }
  if (typeof controledMihomoConfig !== 'object')
    controledMihomoConfig = defaultControledMihomoConfig
  return controledMihomoConfig
}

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
  await getControledMihomoConfig()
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
  await getControledMihomoConfig()
  const previousTunEnabled = controledMihomoConfig.tun?.enable ?? false
  const patchToMerge = JSON.parse(JSON.stringify(patch)) as Partial<MihomoConfig>
  controledMihomoConfig = deepMerge(controledMihomoConfig, patchToMerge)
  const { logLevel } = await generateProfile()
  await writeFile(controledMihomoConfigPath(), stringifyYaml(controledMihomoConfig), 'utf-8')

  const currentTunEnabled = controledMihomoConfig.tun?.enable ?? false
  if (currentTunEnabled !== previousTunEnabled) {
    const { setPublicDNS, recoverDNS } = await import('../core/manager')
    if (currentTunEnabled) {
      await setPublicDNS().catch(() => {})
    } else {
      await recoverDNS().catch(() => {})
    }
  }

  try {
    const { patchMihomoConfig, applyLogLevel } = await import('../core/mihomoApi')
    const { 'log-level': patchedLogLevel, ...rest } = patch as Partial<ControllerConfigs>
    if (Object.keys(rest).length) await patchMihomoConfig(rest)
    if (patchedLogLevel !== undefined) await applyLogLevel(logLevel)
  } catch {
    // running core may not be ready; changes will apply on next restart/reload
  }
}
