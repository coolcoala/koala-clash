import {
  getControledMihomoConfig,
  getProfileConfig,
  getProfile,
  getProfileStr,
  getAppConfig
} from '../config'
import { mihomoProfileWorkDir, mihomoWorkConfigPath, rulePath } from '../utils/dirs'
import { parseYaml, stringifyYaml } from '../utils/yaml'
import { mkdir, readFile, writeFile } from 'fs/promises'
import { deepMerge } from '../utils/merge'
import {
  defaultControledMihomoConfig,
  defaultDnsConfig,
  defaultFindProcessMode,
  defaultTunConfig
} from '../utils/template'
import { linkGeoFiles } from '../utils/geo'
import { existsSync } from 'fs'
import { ruleProblem, ruleScopeOf } from '../../shared/rule-check'

let runtimeConfigStr: string,
  rawProfileStr: string,
  currentProfileStr: string,
  runtimeConfig: MihomoConfig,
  lastMixedPort: number | undefined

const LOG_LEVELS: readonly LogLevel[] = ['silent', 'error', 'warning', 'info', 'debug']

const STDOUT_PARSEABLE_LOG_LEVELS: readonly LogLevel[] = ['info', 'debug']

export const PORT_KEYS: readonly MihomoPortKey[] = [
  'port',
  'socks-port',
  'redir-port',
  'tproxy-port',
  'mixed-port'
]

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isLogLevel(value: unknown): value is LogLevel {
  return LOG_LEVELS.includes(value as LogLevel)
}

function isPort(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= 65535
}

// A port declared by the profile wins, unless the user has set that port in the app settings
function resolvePorts(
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

// Like the ports, a log level declared by the profile wins unless the user has set one in the app settings
function resolveLogLevel(
  profile: Partial<MihomoConfig>,
  controledMihomoConfig: Partial<MihomoConfig>,
  customLogLevel: boolean
): MihomoLogLevelInfo {
  const declared = profile['log-level']
  const profileValue = isLogLevel(declared) ? declared : undefined
  const fromProfile = profileValue !== undefined && !customLogLevel
  const controled = controledMihomoConfig['log-level']
  return {
    value: fromProfile ? profileValue : isLogLevel(controled) ? controled : 'info',
    profileValue,
    fromProfile
  }
}

export async function getEffectiveLogLevel(): Promise<MihomoLogLevelInfo> {
  const { current } = await getProfileConfig()
  const { customLogLevel = false } = await getAppConfig()
  return resolveLogLevel(
    await getProfile(current),
    await getControledMihomoConfig(),
    customLogLevel
  )
}

export const GEO_URL_KEYS: readonly MihomoGeoUrlKey[] = ['geoip', 'geosite', 'mmdb', 'asn']

export const GEO_KEYS: readonly MihomoGeoKey[] = [
  ...GEO_URL_KEYS,
  'geodata-mode',
  'geo-auto-update',
  'geo-update-interval'
]

export function geoSetting(config: Partial<MihomoConfig>, key: MihomoGeoKey): unknown {
  if ((GEO_URL_KEYS as readonly string[]).includes(key)) {
    const urls = config['geox-url']
    return isPlainObject(urls) ? urls[key] : undefined
  }
  return config[key]
}

function isGeoValue(key: MihomoGeoKey, value: unknown): boolean {
  switch (key) {
    case 'geodata-mode':
    case 'geo-auto-update':
      return typeof value === 'boolean'
    case 'geo-update-interval':
      return Number.isInteger(value) && (value as number) > 0
    default:
      return typeof value === 'string' && value !== ''
  }
}

// Like the ports, a geo setting declared by the profile wins unless the user has set it in the app.
// The geo databases are shared by all profiles, so they follow the current one
function resolveGeo(
  profile: Partial<MihomoConfig>,
  controledMihomoConfig: Partial<MihomoConfig>,
  customGeo: MihomoGeoKey[]
): MihomoGeoSettings {
  const geo = {} as Record<MihomoGeoKey, MihomoSettingInfo<unknown>>
  for (const key of GEO_KEYS) {
    const declared = geoSetting(profile, key)
    const profileValue = isGeoValue(key, declared) ? declared : undefined
    const fromProfile = profileValue !== undefined && !customGeo.includes(key)
    const controled = geoSetting(controledMihomoConfig, key)
    geo[key] = {
      value: fromProfile
        ? profileValue
        : isGeoValue(key, controled)
          ? controled
          : geoSetting(defaultControledMihomoConfig, key),
      profileValue,
      fromProfile
    }
  }
  return geo as MihomoGeoSettings
}

export async function getEffectiveGeo(): Promise<MihomoGeoSettings> {
  const { current } = await getProfileConfig()
  const { customGeo = [] } = await getAppConfig()
  return resolveGeo(await getProfile(current), await getControledMihomoConfig(), customGeo)
}

// 辅助函数：处理带偏移量的规则
// Own rules (profiles/<id>.rules.yaml) the core would refuse in the last built config
let skippedRules: SkippedRules = { rules: [] }

export const getSkippedRules = (): SkippedRules => skippedRules

// "N,RULE" puts a rule at position N; the rule itself follows the number
const withoutOffset = (line: string): string => {
  const parts = line.split(',')
  return parts.length >= 3 && parts[0].trim() !== '' && !isNaN(Number(parts[0]))
    ? parts.slice(1).join(',')
    : line
}

function processRulesWithOffset(ruleStrings: string[], currentRules: string[], isAppend = false) {
  const normalRules: string[] = []
  const rules = [...currentRules]

  ruleStrings.forEach((ruleStr) => {
    const parts = ruleStr.split(',')
    const firstPartIsNumber =
      !isNaN(Number(parts[0])) && parts[0].trim() !== '' && parts.length >= 3

    if (firstPartIsNumber) {
      const offset = parseInt(parts[0])
      const rule = parts.slice(1).join(',')

      if (isAppend) {
        // 后置规则的插入位置计算
        const insertPosition = Math.max(0, rules.length - Math.min(offset, rules.length))
        rules.splice(insertPosition, 0, rule)
      } else {
        // 前置规则的插入位置计算
        const insertPosition = Math.min(offset, rules.length)
        rules.splice(insertPosition, 0, rule)
      }
    } else {
      normalRules.push(ruleStr)
    }
  })

  return { normalRules, insertRules: rules }
}

export async function generateProfile(): Promise<{ logLevel: LogLevel }> {
  const { current } = await getProfileConfig()
  const appConfig = await getAppConfig()
  const {
    diffWorkDir = false,
    customPorts = [],
    customLogLevel = false,
    customGeo = []
  } = appConfig
  const proxyModeEnabled = appConfig.proxyMode ?? false
  const currentProfile = await getProfile(current)
  rawProfileStr = await getProfileStr(current)
  currentProfileStr = stringifyYaml(currentProfile)
  const controledMihomoConfig = await getControledMihomoConfig()

  const configToMerge = JSON.parse(JSON.stringify(controledMihomoConfig))
  const logLevel = resolveLogLevel(currentProfile, controledMihomoConfig, customLogLevel)
  if (logLevel.fromProfile) delete configToMerge['log-level']
  const ports = resolvePorts(currentProfile, controledMihomoConfig, customPorts)
  for (const key of PORT_KEYS) {
    if (ports[key].fromProfile) delete configToMerge[key]
  }
  const geo = resolveGeo(currentProfile, controledMihomoConfig, customGeo)
  const profileGeoxUrl = isPlainObject(currentProfile['geox-url']) ? currentProfile['geox-url'] : {}
  currentProfile['geox-url'] = {
    ...profileGeoxUrl,
    ...Object.fromEntries(GEO_URL_KEYS.map((key) => [key, geo[key].value]))
  }
  currentProfile['geodata-mode'] = geo['geodata-mode'].value
  currentProfile['geo-auto-update'] = geo['geo-auto-update'].value
  currentProfile['geo-update-interval'] = geo['geo-update-interval'].value
  delete configToMerge['geox-url']
  delete configToMerge['geodata-mode']
  delete configToMerge['geo-auto-update']
  delete configToMerge['geo-update-interval']
  // The app only turns TUN on and off; the rest is the profile's own block, or the app's
  // defaults when it has none. They are kept while TUN is off, as switching it on patches only `enable`
  const tunEnabled = controledMihomoConfig.tun?.enable ?? false
  const profileTun = isPlainObject(currentProfile.tun) ? currentProfile.tun : defaultTunConfig
  currentProfile.tun = { ...profileTun, enable: tunEnabled }
  delete configToMerge.tun
  // Likewise DNS is the profile's own block, or the app's defaults when it has none. They keep
  // mihomo's resolver on even while TUN is off, as switching TUN on patches only `tun.enable`
  if (!isPlainObject(currentProfile.dns)) {
    currentProfile.dns = structuredClone(defaultDnsConfig)
  }
  if (currentProfile['find-process-mode'] === undefined) {
    currentProfile['find-process-mode'] = defaultFindProcessMode
  }

  skippedRules = { profileId: current, rules: [] }
  const ruleFilePath = rulePath(current || 'default')
  if (existsSync(ruleFilePath)) {
    const ruleFileContent = await readFile(ruleFilePath, 'utf-8')
    const ruleData = parseYaml(ruleFileContent) as {
      prepend?: string[]
      append?: string[]
      delete?: string[]
    } | null

    if (ruleData && typeof ruleData === 'object') {
      // 确保 rules 数组存在
      if (!currentProfile.rules) {
        currentProfile.rules = [] as unknown as []
      }

      let rules = [...currentProfile.rules] as unknown as string[]

      // 处理前置规则
      if (ruleData.prepend?.length) {
        const { normalRules: prependRules, insertRules } = processRulesWithOffset(
          ruleData.prepend,
          rules
        )
        rules = [...prependRules, ...insertRules]
      }

      // 处理后置规则
      if (ruleData.append?.length) {
        const { normalRules: appendRules, insertRules } = processRulesWithOffset(
          ruleData.append,
          rules,
          true
        )
        rules = [...insertRules, ...appendRules]
      }

      // 处理删除规则
      if (ruleData.delete?.length) {
        const deleteSet = new Set(ruleData.delete)
        rules = rules.filter((rule) => {
          const ruleStr = Array.isArray(rule) ? rule.join(',') : rule
          return !deleteSet.has(ruleStr)
        })
      }

      // One own rule naming a group the subscription has since renamed would make the core
      // refuse the whole config. Such rules stay in the file but are left out here, after the
      // offsets are applied so the others keep their places; the rules page lists them
      const scope = ruleScopeOf(currentProfile)
      const broken = new Map<string, SkippedRule>()
      for (const line of [...(ruleData.prepend ?? []), ...(ruleData.append ?? [])]) {
        if (typeof line !== 'string') continue
        const rule = withoutOffset(line)
        const problem = ruleProblem(rule, scope)
        if (problem) broken.set(rule, { rule, problem })
      }
      if (broken.size > 0) {
        rules = rules.filter((rule) => !broken.has(Array.isArray(rule) ? rule.join(',') : rule))
        skippedRules = { profileId: current, rules: [...broken.values()] }
      }

      currentProfile.rules = rules as unknown as []
    }
  }

  const profile = deepMerge(JSON.parse(JSON.stringify(currentProfile)), configToMerge)

  if (!tunEnabled && !proxyModeEnabled) {
    profile.port = 0
    profile['socks-port'] = 0
    profile['redir-port'] = 0
    profile['tproxy-port'] = 0
    profile['mixed-port'] = 0
  }

  await cleanProfile(profile)

  runtimeConfig = profile
  runtimeConfigStr = stringifyYaml(profile)
  if (diffWorkDir) {
    await prepareProfileWorkDir(current)
  }
  await writeFile(
    diffWorkDir ? mihomoWorkConfigPath(current) : mihomoWorkConfigPath('work'),
    runtimeConfigStr
  )

  // The mixed port can follow the profile, so switching profiles may move it
  const previousMixedPort = lastMixedPort
  lastMixedPort = ports['mixed-port'].value
  if (
    previousMixedPort !== undefined &&
    previousMixedPort !== lastMixedPort &&
    proxyModeEnabled &&
    appConfig.sysProxy?.enable
  ) {
    const { triggerSysProxy } = await import('../sys/sysproxy')
    await triggerSysProxy(true, appConfig.onlyActiveDevice ?? false).catch(() => {})
  }
  return { logLevel: logLevel.value }
}

async function cleanProfile(profile: MihomoConfig): Promise<void> {
  if (!STDOUT_PARSEABLE_LOG_LEVELS.includes(profile['log-level'])) {
    profile['log-level'] = 'info'
  }

  configureLanSettings(profile)
  cleanBooleanConfigs(profile)
  cleanNumberConfigs(profile)
  cleanStringConfigs(profile)
  cleanAuthenticationConfig(profile)
  cleanProxyConfigs(profile)
}

function cleanBooleanConfigs(profile: MihomoConfig): void {
  if (profile.ipv6) {
    delete (profile as Partial<MihomoConfig>).ipv6
  }

  const booleanConfigs = ['geodata-mode', 'geo-auto-update']

  booleanConfigs.forEach((key) => {
    if (!profile[key]) delete (profile as Partial<MihomoConfig>)[key]
  })
}

function cleanNumberConfigs(profile: MihomoConfig): void {
  ;['port', 'socks-port', 'redir-port', 'tproxy-port', 'mixed-port'].forEach((key) => {
    if (profile[key] === 0) delete (profile as Partial<MihomoConfig>)[key]
  })
}

function cleanStringConfigs(profile: MihomoConfig): void {
  const partialProfile = profile as Partial<MihomoConfig>

  if (profile.mode === 'rule') delete partialProfile.mode

  if (profile.secret === '') delete partialProfile.secret

  if (profile['external-controller'] === '') {
    delete partialProfile['external-controller']
    delete partialProfile['external-ui']
    delete partialProfile['external-ui-url']
    delete partialProfile['external-controller-cors']
  } else if (profile['external-ui'] === '') {
    delete partialProfile['external-ui']
    delete partialProfile['external-ui-url']
  }
}

function configureLanSettings(profile: MihomoConfig): void {
  const partialProfile = profile as Partial<MihomoConfig>

  if (!profile['allow-lan']) {
    delete partialProfile['lan-allowed-ips']
    delete partialProfile['lan-disallowed-ips']
    return
  }

  if (!profile['allow-lan']) {
    delete partialProfile['allow-lan']
    delete partialProfile['lan-allowed-ips']
    delete partialProfile['lan-disallowed-ips']
    return
  }

  const allowedIps = profile['lan-allowed-ips']
  if (allowedIps?.length === 0) {
    delete partialProfile['lan-allowed-ips']
  } else if (allowedIps && !allowedIps.some((ip: string) => ip.startsWith('127.0.0.1/'))) {
    allowedIps.push('127.0.0.1/8')
  }

  if (profile['lan-disallowed-ips']?.length === 0) {
    delete partialProfile['lan-disallowed-ips']
  }
}

function cleanAuthenticationConfig(profile: MihomoConfig): void {
  if (profile.authentication?.length === 0) {
    const partialProfile = profile as Partial<MihomoConfig>
    delete partialProfile.authentication
    delete partialProfile['skip-auth-prefixes']
  }
}

function cleanProxyConfigs(profile: MihomoConfig): void {
  const partialProfile = profile as Partial<MihomoConfig>
  const arrayConfigs = ['proxies', 'proxy-groups', 'rules']
  const objectConfigs = ['proxy-providers', 'rule-providers']

  arrayConfigs.forEach((key) => {
    if (Array.isArray(profile[key]) && profile[key]?.length === 0) {
      delete partialProfile[key]
    }
  })

  objectConfigs.forEach((key) => {
    const value = profile[key]
    if (
      value === null ||
      value === undefined ||
      (value && typeof value === 'object' && Object.keys(value).length === 0)
    ) {
      delete partialProfile[key]
    }
  })
}

async function prepareProfileWorkDir(current: string | undefined): Promise<void> {
  if (!existsSync(mihomoProfileWorkDir(current))) {
    await mkdir(mihomoProfileWorkDir(current), { recursive: true })
  }
  await linkGeoFiles(mihomoProfileWorkDir(current))
}

export async function getRuntimeConfigStr(): Promise<string> {
  return runtimeConfigStr
}

export async function getRawProfileStr(): Promise<string> {
  return rawProfileStr
}

export async function getCurrentProfileStr(): Promise<string> {
  return currentProfileStr
}

export async function getRuntimeConfig(): Promise<MihomoConfig> {
  return runtimeConfig
}
