import { getAppConfig } from './app'
import { getProfile, getProfileConfig } from './profileStore'
import { getControledMihomoConfig } from './mihomoStore'
import { defaultControledMihomoConfig } from '../utils/template'

export const PORT_KEYS: readonly MihomoPortKey[] = [
  'port',
  'socks-port',
  'redir-port',
  'tproxy-port',
  'mixed-port'
]

export function isPort(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= 65535
}

// A port declared by the profile wins, unless the user has set that port in the app settings
export function resolvePorts(
  profile: Partial<MihomoConfig>,
  controledMihomoConfig: Partial<MihomoConfig>,
  customPorts: MihomoPortKey[]
): Record<MihomoPortKey, MihomoPortInfo> {
  const ports = {} as Record<MihomoPortKey, MihomoPortInfo>
  for (const key of PORT_KEYS) {
    const declared = profile[key]
    const profileValue = isPort(declared) ? declared : undefined
    const fromProfile = profileValue !== undefined && !customPorts.includes(key)
    ports[key] = {
      value: fromProfile
        ? profileValue
        : (controledMihomoConfig[key] ?? defaultControledMihomoConfig[key] ?? 0),
      profileValue,
      fromProfile
    }
  }
  return ports
}

export async function getEffectivePorts(): Promise<Record<MihomoPortKey, MihomoPortInfo>> {
  const { current } = await getProfileConfig()
  const { customPorts = [] } = await getAppConfig()
  return resolvePorts(await getProfile(current), await getControledMihomoConfig(), customPorts)
}

export async function getMixedPort(): Promise<number> {
  return (await getEffectivePorts())['mixed-port'].value
}
