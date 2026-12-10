import {
  mihomoProfileWorkDir,
  mihomoTestDir,
  mihomoWorkDir,
  profileBasePath,
  profileConfigPath,
  profilePatchPath,
  profilePath,
  rulePath
} from '../utils/dirs'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { restartCore, testConfigFile, waitForCoreStart } from '../core/manager'
import { getRuntimeConfig } from '../core/factory'
import { isConfigRejection, mihomoHotReloadConfig } from '../core/mihomoApi'
import { CoreError, getCoreState } from '../core/status'
import { getAppConfig, patchAppConfig } from './app'
import { getControledMihomoConfig, patchControledMihomoConfig } from './controledMihomo'
import { ipcMain } from 'electron'
import { mainWindow } from '..'
import { existsSync } from 'fs'
import axios, { AxiosResponse } from 'axios'
import https from 'https'
import { parseYaml, stringifyYaml } from '../utils/yaml'
import { defaultProfile } from '../utils/template'
import { dirname, join } from 'path'
import { deepMerge } from '../utils/merge'
import { getUserAgent } from '../utils/userAgent'
import { decodeHeaderText } from '../utils/headers'
import { getHWID, getDeviceOS, getOSVersion, getDeviceModel } from '../utils/deviceInfo'
import { t } from '../utils/i18n'
import { downloadCustomCss } from '../resolve/theme'
import {
  applyProfilePatch,
  diffProfile,
  parseProfilePatch,
  serializeProfilePatch,
  type PatchOp
} from '../utils/profilePatch'

let profileConfig: ProfileConfig // profile.yaml

// Profile operations change the shared config across several awaits, so they run one at a time
let profileQueue: Promise<unknown> = Promise.resolve()

function withProfileLock<T>(task: () => Promise<T>): Promise<T> {
  const run = profileQueue.then(task)
  profileQueue = run.catch(() => {})
  return run
}

export async function getProfileConfig(force = false): Promise<ProfileConfig> {
  if (force || !profileConfig) {
    const data = await readFile(profileConfigPath(), 'utf-8')
    profileConfig = parseYaml(data) || { items: [] }
  }
  if (typeof profileConfig !== 'object') profileConfig = { items: [] }
  return profileConfig
}

export async function setProfileConfig(config: ProfileConfig): Promise<void> {
  await withProfileLock(() => saveProfileConfig(config))
}

async function saveProfileConfig(config: ProfileConfig): Promise<void> {
  profileConfig = config
  await writeFile(profileConfigPath(), stringifyYaml(config), 'utf-8')
}

export async function getProfileItem(id: string | undefined): Promise<ProfileItem | undefined> {
  const { items } = await getProfileConfig()
  if (!id || id === 'default') return { id: 'default', type: 'local', name: t('ui.blankSubscription') }
  return items?.find((item) => item.id === id)
}

export async function changeCurrentProfile(id: string): Promise<void> {
  await withProfileLock(() => switchCurrentProfile(id))
}

async function switchCurrentProfile(id: string): Promise<void> {
  const config = await getProfileConfig()
  const previous = config.current
  config.current = id
  await saveProfileConfig(config)
  try {
    await applyCurrentProfile()
  } catch (e) {
    // The core kept the previous profile; restore it unless something switched away meanwhile
    if (config.current === id) {
      config.current = previous
      await saveProfileConfig(config)
    }
    throw e
  }
  await enforceGlobalModeRestriction(id)
  await applyProfileAppSettings(id)
  const profile = await getProfileItem(id)
  await patchAppConfig({ customTheme: profile?.customCss || 'default.css' })
  mainWindow?.webContents.send('appConfigUpdated')
}

// Brings the core in line with the current profile, throwing only when the core refused the profile
async function applyCurrentProfile(): Promise<void> {
  await waitForCoreStart()
  // A core that is not running loads the current profile whenever it gets started
  if (getCoreState().status !== 'running') return
  try {
    await mihomoHotReloadConfig()
    return
  } catch (e) {
    if (isConfigRejection(e)) throw e
    // e.g. providers still downloading when the request timed out; a restart applies it anyway
  }
  await restartCoreUntilUp()
}

// Waiting for the providers as well would hold the profile lock for as long as they download
async function restartCoreUntilUp(): Promise<void> {
  void restartCore()
  await waitForCoreStart()
}

export async function updateProfileItem(item: ProfileItem): Promise<void> {
  await withProfileLock(() => replaceProfileItem(item))
}

async function replaceProfileItem(item: ProfileItem): Promise<void> {
  const config = await getProfileConfig()
  const index = (config.items ?? []).findIndex((i) => i.id === item.id)
  if (index === -1) {
    throw new Error('Profile not found')
  }
  config.items[index] = item
  await saveProfileConfig(config)
}

export async function addProfileItem(item: Partial<ProfileItem>): Promise<void> {
  if (item.url && item.type === 'remote') {
    const config = await getProfileConfig()
    const duplicate = config.items?.find((existing) => existing.url === item.url && existing.id !== item.id)
    if (duplicate) {
      throw new Error(t('error.duplicateProfile'))
    }
  }
  const { item: newItem, hwidLimitSupportUrl, editsDropped } = await createProfile(item)
  // The download above stays outside the lock, it can take long and changes nothing shared
  await withProfileLock(async () => {
    const config = await getProfileConfig()
    const isExisting = !!(await getProfileItem(newItem.id))
    if (isExisting) {
      await replaceProfileItem(newItem)
    } else {
      if (!config.items) config.items = []
      config.items.push(newItem)
      await saveProfileConfig(config)
    }

    if (!isExisting || !config.current) {
      await switchCurrentProfile(newItem.id)
    } else if (config.current === newItem.id) {
      await enforceGlobalModeRestriction(newItem.id)
      await applyProfileAppSettings(newItem.id)
      await patchAppConfig({ customTheme: newItem.customCss || 'default.css' })
      mainWindow?.webContents.send('appConfigUpdated')
    }
  })

  // The profile is already saved at this point, the errors only report to the user
  if (hwidLimitSupportUrl !== undefined) {
    throw new Error(`HWID_LIMIT:${hwidLimitSupportUrl}`)
  }
  if (editsDropped) {
    throw new ProfileEditsDroppedError(newItem.name)
  }
}

export class ProfileEditsDroppedError extends Error {
  constructor(profileName: string) {
    super(t('error.profileEditsNotApplied', { name: profileName }))
    this.name = 'ProfileEditsDroppedError'
  }
}

// The `expand-proxy-groups` and `extended-tray-menu` headers let a subscription force the
// corresponding app setting on (or explicitly off). Profiles without them leave the user's own
// choice untouched.
async function applyProfileAppSettings(id: string): Promise<void> {
  const profile = await getProfileItem(id)
  if (!profile) return
  const { expandProxyGroups, useCustomTrayMenu = false } = await getAppConfig()
  const patch: Partial<AppConfig> = {}
  if (profile.expandProxyGroups !== undefined && profile.expandProxyGroups !== expandProxyGroups) {
    patch.expandProxyGroups = profile.expandProxyGroups
  }
  if (profile.extendedTrayMenu !== undefined && profile.extendedTrayMenu !== useCustomTrayMenu) {
    patch.useCustomTrayMenu = profile.extendedTrayMenu
  }
  if (Object.keys(patch).length) await patchAppConfig(patch)
}

// `circle` is the Android name for `indicator`. An unknown value counts as no header, so the
// user's own setting stays in effect.
function parsePingDisplay(value: string): PingDisplay | undefined {
  switch (value.trim().toLowerCase()) {
    case 'ping':
      return 'ping'
    case 'indicator':
    case 'circle':
      return 'indicator'
    default:
      return undefined
  }
}

// `true`/`1` or `false`/`0`; any other value counts as no header
function parseHeaderFlag(value: unknown): boolean | undefined {
  switch (String(value).trim().toLowerCase()) {
    case 'true':
    case '1':
      return true
    case 'false':
    case '0':
      return false
    default:
      return undefined
  }
}

async function enforceGlobalModeRestriction(id: string): Promise<void> {
  const profile = await getProfileItem(id)
  if (profile?.globalMode === false) {
    const { mode } = await getControledMihomoConfig()
    if (mode === 'global') {
      // Also patches the running core, if there is one
      await patchControledMihomoConfig({ mode: 'rule' })
      mainWindow?.webContents.send('controledMihomoConfigUpdated')
      mainWindow?.webContents.send('groupsUpdated')
      ipcMain.emit('updateTrayMenu')
    }
  }
}

export async function removeProfileItem(id: string): Promise<void> {
  await withProfileLock(async () => {
    const config = await getProfileConfig()
    config.items = config.items?.filter((item) => item.id !== id)
    let shouldRestart = false
    if (config.current === id) {
      shouldRestart = true
      if (config.items && config.items.length > 0) {
        config.current = config.items[0].id
      } else {
        config.current = undefined
      }
    }
    await saveProfileConfig(config)
    for (const file of [profilePath(id), profileBasePath(id), profilePatchPath(id)]) {
      await rm(file, { force: true })
    }
    if (shouldRestart) {
      try {
        await mihomoHotReloadConfig()
        return
      } catch {
        // fall back to restart
      }
      await restartCoreUntilUp()
    }
    if (existsSync(mihomoProfileWorkDir(id))) {
      await rm(mihomoProfileWorkDir(id), { recursive: true })
    }
  })
}

export async function getCurrentProfileItem(): Promise<ProfileItem> {
  const { current } = await getProfileConfig()
  return (await getProfileItem(current)) || { id: 'default', type: 'local', name: t('ui.blankSubscription') }
}

async function downloadLogoAsBase64(
  logoUrl: string,
  proxy?: { protocol: string; host: string; port: number }
): Promise<string | null> {
  try {
    const httpsAgent = new https.Agent()
    const res = await axios.get(logoUrl, {
      httpsAgent,
      ...(proxy && { proxy }),
      responseType: 'arraybuffer',
      timeout: 10000
    })
    const contentType = res.headers['content-type'] || 'image/png'
    const base64 = Buffer.from(res.data).toString('base64')
    return `data:${contentType};base64,${base64}`
  } catch {
    return null
  }
}

// `hwidLimitSupportUrl` is set (possibly to '') when the server reported that this device is over the
// HWID limit while updating an existing subscription; the profile is still updated in that case.
export async function createProfile(
  item: Partial<ProfileItem>
): Promise<{ item: ProfileItem; hwidLimitSupportUrl?: string; editsDropped?: boolean }> {
  const id = item.id || new Date().getTime().toString(16)
  let hwidLimitSupportUrl: string | undefined
  let editsDropped = false
  const newItem = {
    id,
    name:
      item.name || (item.type === 'remote' ? t('ui.defaultRemoteName') : t('ui.defaultLocalName')),
    type: item.type,
    customName: item.customName || undefined,
    url: item.url,
    ua: item.ua,
    autoUpdate: item.autoUpdate ?? true,
    interval: item.interval || 0,
    customInterval: item.customInterval || undefined,
    useProxy: item.useProxy || false,
    updated: new Date().getTime()
  } as ProfileItem
  switch (newItem.type) {
    case 'remote': {
      const { 'mixed-port': mixedPort = 0 } = (await getRuntimeConfig()) ?? {}
      if (!item.url) throw new Error('Empty URL')
      let res: AxiosResponse
      try {
        const httpsAgent = new https.Agent()

        res = await axios.get(item.url, {
          httpsAgent,
          ...(newItem.useProxy &&
            mixedPort && {
              proxy: { protocol: 'http', host: '127.0.0.1', port: mixedPort }
            }),
          headers: {
            'User-Agent': newItem.ua || getUserAgent(),
            'x-hwid': getHWID(),
            'x-device-os': getDeviceOS(),
            'x-ver-os': getOSVersion(),
            'x-device-model': getDeviceModel()
          },
          responseType: 'text'
        })
      } catch (error) {
        if (axios.isAxiosError(error)) {
          if (error.code === 'ECONNRESET' || error.code === 'ECONNABORTED') {
            throw new Error(t('error.networkResetOrTimeout', { url: item.url }), { cause: error })
          } else if (error.code === 'CERT_HAS_EXPIRED') {
            throw new Error(t('error.serverCertExpired', { url: item.url }), { cause: error })
          } else if (error.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
            throw new Error(t('error.unableToVerifyCert', { url: item.url }), { cause: error })
          } else if (error.message.includes('Certificate verification failed')) {
            throw new Error(t('error.certVerificationFailed', { url: item.url }), { cause: error })
          } else {
            throw new Error(t('error.requestFailed', { error: error.message }), { cause: error })
          }
        }
        throw error
      }

      let data: string = res.data
      const headers = res.headers
      const hwidLimitKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('x-hwid-limit')
      )
      const hwidMaxDevicesKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('x-hwid-max-devices-reached')
      )
      if (
        (hwidLimitKey && headers[hwidLimitKey] === 'true') ||
        (hwidMaxDevicesKey && headers[hwidMaxDevicesKey] === 'true')
      ) {
        const hwidSupportKey = Object.keys(headers).find((k) =>
          k.toLowerCase().endsWith('support-url')
        )
        hwidLimitSupportUrl = hwidSupportKey ? headers[hwidSupportKey] : ''
        // A new subscription over the limit is not added at all
        if (!(await getProfileItem(id))) {
          throw new Error(`HWID_LIMIT:${hwidLimitSupportUrl}`)
        }
      }
      const contentType = String(headers['content-type'] ?? '').toLowerCase()
      if (
        hwidLimitSupportUrl === undefined &&
        (contentType.includes('text/html') || contentType.includes('text/xml'))
      ) {
        throw new Error(t('error.subscriptionFormatError'))
      }
      const profileTitleKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('profile-title')
      )
      if (profileTitleKey) {
        if (!newItem.customName) newItem.name = decodeHeaderText(headers[profileTitleKey])
      } else {
        const contentDispositionKey = Object.keys(headers).find((k) =>
          k.toLowerCase().endsWith('content-disposition')
        )
        if (contentDispositionKey && newItem.name === 'Remote File') {
          newItem.name = parseFilename(headers[contentDispositionKey])
        }
      }
      const homeKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('profile-web-page-url')
      )
      if (homeKey) {
        newItem.home = headers[homeKey]
      }
      const homeNameKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('profile-web-page-name')
      )
      if (homeNameKey) {
        newItem.homeName = decodeHeaderText(headers[homeNameKey])
      }
      const intervalKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('profile-update-interval')
      )
      if (intervalKey) {
        const minutes = parseInt(headers[intervalKey]) * 60
        if (minutes > 0) {
          newItem.providerInterval = minutes
          const intervalLockKey = Object.keys(headers).find((k) =>
            k.toLowerCase().endsWith('profile-update-interval-lock')
          )
          if (intervalLockKey && parseHeaderFlag(headers[intervalLockKey]) === true) {
            // the user's own interval, manual updates included, gives way to the provider's
            newItem.intervalLocked = true
            newItem.customInterval = undefined
            newItem.autoUpdate = true
          }
          // the provider's interval applies until the user picks their own
          if (!newItem.customInterval) newItem.interval = minutes
        }
      }
      const userinfoKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('subscription-userinfo')
      )
      if (userinfoKey) {
        newItem.extra = parseSubinfo(headers[userinfoKey])
      }
      const logoKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('profile-logo')
      )
      if (logoKey) {
        const logoUrl = headers[logoKey]
        const proxyConfig =
          newItem.useProxy && mixedPort
            ? { protocol: 'http', host: '127.0.0.1', port: mixedPort }
            : undefined
        const base64Logo = await downloadLogoAsBase64(logoUrl, proxyConfig)
        newItem.logo = base64Logo || logoUrl
      }
      const supportUrlKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('support-url')
      )
      if (supportUrlKey) {
        newItem.supportUrl = headers[supportUrlKey]
      }
      const globalModeKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('global-mode')
      )
      if (globalModeKey) {
        newItem.globalMode = headers[globalModeKey].toLowerCase() !== 'false'
      }
      const expandProxyGroupsKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('expand-proxy-groups')
      )
      if (expandProxyGroupsKey) {
        newItem.expandProxyGroups = String(headers[expandProxyGroupsKey]).toLowerCase() !== 'false'
      }
      const extendedTrayMenuKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('extended-tray-menu')
      )
      if (extendedTrayMenuKey) {
        newItem.extendedTrayMenu = parseHeaderFlag(headers[extendedTrayMenuKey])
      }
      const pingDisplayKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('ping-display')
      )
      if (pingDisplayKey) {
        newItem.pingDisplay = parsePingDisplay(String(headers[pingDisplayKey]))
      }
      const keepEditsKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('profile-keep-edits')
      )
      if (keepEditsKey && parseHeaderFlag(headers[keepEditsKey]) === false) {
        newItem.discardEdits = true
      }
      const announceKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('announce')
      )
      if (announceKey) {
        newItem.announce = decodeHeaderText(headers[announceKey]).replace(/\\n/g, '\n')
      }
      const customCssKey = Object.keys(headers).find((k) =>
        k.toLowerCase().endsWith('custom-css')
      )
      if (customCssKey) {
        const cssUrl = headers[customCssKey]
        try {
          const proxyConfig =
            newItem.useProxy && mixedPort
              ? { protocol: 'http', host: '127.0.0.1', port: mixedPort }
              : undefined
          const existingProfile = await getProfileItem(id)
          newItem.customCss = await downloadCustomCss(cssUrl, proxyConfig, existingProfile?.customCss)
        } catch {
          // ignore css download failure
        }
      }
      if (hwidLimitSupportUrl !== undefined) {
        // Over the limit the server's response still replaces the stored config, otherwise the
        // previously downloaded one keeps working. A body that is not a config is stored as empty.
        try {
          verifyProfileStr(data)
        } catch {
          data = ''
        }
      } else {
        verifyProfileStr(data)
      }
      editsDropped = !(await saveDownloadedProfile(id, data, !newItem.discardEdits))
      break
    }
    case 'local': {
      const data = item.file || ''
      await writeProfileStr(id, data)
      break
    }
  }
  return { item: newItem, hwidLimitSupportUrl, editsDropped }
}

function verifyProfileStr(data: string): void {
  let parsed: MihomoConfig
  try {
    parsed = parseYaml<MihomoConfig>(data)
  } catch (error) {
    throw new Error(t('error.subscriptionFormatError') + '\n' + (error as Error).message, {
      cause: error
    })
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed) ||
    !(
      'proxies' in parsed ||
      'proxy-providers' in parsed ||
      'proxy-groups' in parsed ||
      'rules' in parsed ||
      'rule-providers' in parsed ||
      'dns' in parsed ||
      'tun' in parsed ||
      'mixed-port' in parsed
    )
  ) {
    throw new Error(t('error.subscriptionFormatError'))
  }
}

export async function getProfileStr(id: string | undefined): Promise<string> {
  if (existsSync(profilePath(id || 'default'))) {
    return await readFile(profilePath(id || 'default'), 'utf-8')
  } else {
    return stringifyYaml(defaultProfile)
  }
}

export async function getProfileParseStr(id: string | undefined): Promise<string> {
  let data: string
  if (existsSync(profilePath(id || 'default'))) {
    data = await readFile(profilePath(id || 'default'), 'utf-8')
  } else {
    data = stringifyYaml(defaultProfile)
  }
  const profile = deepMerge(parseYaml<object>(data), {})
  return stringifyYaml(profile)
}

// Saves the profile as the user edited it. A subscription also keeps what they changed in it, to be
// laid over its next versions
export async function setProfileStr(id: string, content: string): Promise<void> {
  let base = await readProfileBase(id)
  if (base === undefined && (await getProfileItem(id))?.type === 'remote') {
    // Subscriptions downloaded by older versions have no base yet; it is the profile before this edit
    base = await getProfileStr(id)
    await writeFile(profileBasePath(id), base, 'utf-8')
  }
  const baseProfile = base === undefined ? undefined : parseProfileMap(base)
  // A subscription over the device limit may have delivered nothing to compare against
  if (baseProfile && Object.keys(baseProfile).length > 0) {
    await writeProfilePatch(id, diffProfile(baseProfile, parseYaml(content)))
  }
  await writeProfileStr(id, content)
}

// Drops the user's edits of a subscription, going back to it as it was downloaded
export async function resetProfileEdits(id: string): Promise<void> {
  await withProfileLock(async () => {
    await rm(profilePatchPath(id), { force: true })
    const base = await readProfileBase(id)
    if (base !== undefined) await writeProfileStr(id, base)
  })
}

export async function getProfileBaseStr(id: string): Promise<string | null> {
  return (await readProfileBase(id)) ?? null
}

export async function isProfileEdited(id: string): Promise<boolean> {
  return existsSync(profilePatchPath(id))
}

async function readProfileBase(id: string): Promise<string | undefined> {
  if (!existsSync(profileBasePath(id))) return undefined
  return await readFile(profileBasePath(id), 'utf-8')
}

async function readProfilePatch(id: string): Promise<PatchOp[]> {
  if (!existsSync(profilePatchPath(id))) return []
  try {
    return parseProfilePatch(await readFile(profilePatchPath(id), 'utf-8'))
  } catch {
    return []
  }
}

async function writeProfilePatch(id: string, ops: PatchOp[]): Promise<void> {
  if (ops.length) {
    await writeFile(profilePatchPath(id), serializeProfilePatch(ops), 'utf-8')
  } else {
    await rm(profilePatchPath(id), { force: true })
  }
}

function parseProfileMap(content: string): Record<string, unknown> | undefined {
  try {
    const profile = parseYaml(content)
    return typeof profile === 'object' && profile !== null && !Array.isArray(profile)
      ? (profile as Record<string, unknown>)
      : undefined
  } catch {
    return undefined
  }
}

// Saves a newly downloaded subscription with the user's edits laid over it, or without them when
// the provider does not let them survive updates. Returns false when they had to be left out
async function saveDownloadedProfile(
  id: string,
  data: string,
  keepEdits: boolean
): Promise<boolean> {
  await writeFile(profileBasePath(id), data, 'utf-8')
  if (!keepEdits) await writeProfilePatch(id, [])
  const patch = await readProfilePatch(id)
  const profile = parseProfileMap(data)
  if (!patch.length || !profile || Object.keys(profile).length === 0) {
    await writeProfileStr(id, data)
    return true
  }
  const edited = await applyProfileEdits(id, data, patch)
  await writeProfileStr(id, edited ?? data)
  return edited !== undefined
}

// The subscription with the user's edits, unless mihomo rejects it only because of them, e.g. a
// group of theirs naming a proxy the subscription no longer has. The edits stay saved for the next version
async function applyProfileEdits(
  id: string,
  data: string,
  patch: PatchOp[]
): Promise<string | undefined> {
  let edited: string
  try {
    edited = applyProfilePatch(data, patch)
  } catch {
    return undefined
  }
  if (await isProfileAccepted(id, edited)) return edited
  return (await isProfileAccepted(id, data)) ? undefined : edited
}

async function isProfileAccepted(id: string, content: string): Promise<boolean> {
  const file = join(mihomoTestDir(), `profile-${id}.yaml`)
  await writeFile(file, content, 'utf-8')
  try {
    await testConfigFile(file)
    return true
  } catch (e) {
    // A core that cannot run says nothing about the profile
    return !(e instanceof CoreError && e.reason === 'config-invalid')
  } finally {
    await rm(file, { force: true })
  }
}

async function writeProfileStr(id: string, content: string): Promise<void> {
  const { current } = await getProfileConfig()
  await writeFile(profilePath(id), content, 'utf-8')
  if (current === id) {
    try {
      await mihomoHotReloadConfig()
      return
    } catch {
      // fall back to restart
    }
    await restartCore()
  }
}

export async function getProfile(id: string | undefined): Promise<MihomoConfig> {
  const profile = await getProfileStr(id)
  let result = parseYaml<MihomoConfig>(profile)
  if (typeof result !== 'object') result = {} as MihomoConfig
  return result
}

// attachment;filename=xxx.yaml; filename*=UTF-8''%xx%xx%xx
function parseFilename(str: string): string {
  if (str.match(/filename\*=.*''/)) {
    return decodeURIComponent(str.split(/filename\*=.*''/)[1])
  } else {
    return str.split('filename=')[1]
  }
}

// subscription-userinfo: upload=1234; download=2234; total=1024000; expire=2218532293
function parseSubinfo(str: string): SubscriptionUserInfo {
  const parts = str.split(';')
  const obj = {} as SubscriptionUserInfo
  parts.forEach((part) => {
    const [key, value] = part.trim().split('=')
    obj[key] = parseInt(value)
  })
  return obj
}

function isAbsolutePath(path: string): boolean {
  return path.startsWith('/') || /^[a-zA-Z]:\\/.test(path)
}

export async function getFileStr(path: string): Promise<string> {
  const { diffWorkDir = false } = await getAppConfig()
  const { current } = await getProfileConfig()
  if (isAbsolutePath(path)) {
    return await readFile(path, 'utf-8')
  } else {
    return await readFile(
      join(diffWorkDir ? mihomoProfileWorkDir(current) : mihomoWorkDir(), path),
      'utf-8'
    )
  }
}

export async function setFileStr(path: string, content: string): Promise<void> {
  const { diffWorkDir = false } = await getAppConfig()
  const { current } = await getProfileConfig()
  if (isAbsolutePath(path)) {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content, 'utf-8')
  } else {
    const target = join(diffWorkDir ? mihomoProfileWorkDir(current) : mihomoWorkDir(), path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content, 'utf-8')
  }
}

export async function getRuleStr(id: string): Promise<string> {
  // 规则文件不存在属于正常情况（尚未添加自定义规则），不应作为错误抛出，
  // 否则渲染层无法区分「没有规则」和「读取失败」
  if (!existsSync(rulePath(id))) {
    return ''
  }
  return await readFile(rulePath(id), 'utf-8')
}

export async function setRuleStr(id: string, str: string): Promise<void> {
  await writeFile(rulePath(id), str, 'utf-8')
}

export async function convertMrsRuleset(filePath: string, behavior: string): Promise<string> {
  const { exec } = await import('child_process')
  const { promisify } = await import('util')
  const execAsync = promisify(exec)
  const { mihomoCorePath } = await import('../utils/dirs')
  const { getAppConfig } = await import('./app')
  const { tmpdir } = await import('os')
  const { randomBytes } = await import('crypto')
  const { unlink } = await import('fs/promises')

  const { core = 'mihomo' } = await getAppConfig()
  const corePath = mihomoCorePath(core)
  const { diffWorkDir = false } = await getAppConfig()
  const { current } = await getProfileConfig()
  let fullPath: string
  if (isAbsolutePath(filePath)) {
    fullPath = filePath
  } else {
    fullPath = join(diffWorkDir ? mihomoProfileWorkDir(current) : mihomoWorkDir(), filePath)
  }

  const tempFileName = `mrs-convert-${randomBytes(8).toString('hex')}.txt`
  const tempFilePath = join(tmpdir(), tempFileName)

  try {
    // 使用 mihomo convert-ruleset 命令转换 MRS 文件为 text 格式
    // 命令格式: mihomo convert-ruleset <behavior> <format> <source>
    await execAsync(`"${corePath}" convert-ruleset ${behavior} mrs "${fullPath}" "${tempFilePath}"`)
    const content = await readFile(tempFilePath, 'utf-8')
    await unlink(tempFilePath)

    return content
  } catch (error) {
    try {
      await unlink(tempFilePath)
    } catch {
      // ignore
    }
    throw error
  }
}
