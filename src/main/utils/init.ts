import {
  appConfigPath,
  controledMihomoConfigPath,
  dataDir,
  isPortable,
  logDir,
  mihomoTestDir,
  mihomoWorkDir,
  profileConfigPath,
  profilePath,
  profilesDir,
  resourcesFilesDir,
  rulesDir,
  themesDir
} from './dirs'
import {
  defaultConfig,
  defaultControledMihomoConfig,
  defaultProfile,
  defaultProfileConfig
} from './template'
import { stringifyYaml } from './yaml'
import { mkdir, writeFile, cp, rm, readdir } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'
import { GEO_FILES, linkGeoFiles, removeUnusedMetadb } from './geo'
import {
  startPacServer
} from '../resolve/server'
import { triggerSysProxy } from '../sys/sysproxy'
import {
  getAppConfig,
  getControledMihomoConfig,
  getProfileConfig,
  patchAppConfig,
  patchControledMihomoConfig,
  removeLegacyControledMihomoKeys
} from '../config'
import { app } from 'electron'
import { startNetworkDetection } from '../core/manager'
import { GEO_KEYS, PORT_KEYS, geoSetting } from '../core/factory'
import { initKeyManager } from '../service/manager'
import { migrateFromOldApp } from './migration'
import { cleanupLogs } from './logs'

async function initDirs(): Promise<void> {
  if (!existsSync(dataDir())) {
    await mkdir(dataDir())
  }
  const dirs = [
    themesDir(),
    profilesDir(),
    rulesDir(),
    mihomoWorkDir(),
    logDir(),
    mihomoTestDir(),
  ]
  await Promise.all(
    dirs.map(async (dir) => {
      if (!existsSync(dir)) {
        await mkdir(dir, { recursive: true })
      }
    })
  )
}

async function initConfig(): Promise<void> {
  const configTasks: Promise<void>[] = []

  if (!existsSync(appConfigPath())) {
    // Recover a backup if the primary file disappeared during a previous update.
    configTasks.push(patchAppConfig({}))
  }
  if (!existsSync(profileConfigPath())) {
    configTasks.push(writeFile(profileConfigPath(), stringifyYaml(defaultProfileConfig)))
  }
  if (!existsSync(profilePath('default'))) {
    configTasks.push(writeFile(profilePath('default'), stringifyYaml(defaultProfile)))
  }
  if (!existsSync(controledMihomoConfigPath())) {
    configTasks.push(
      writeFile(controledMihomoConfigPath(), stringifyYaml(defaultControledMihomoConfig))
    )
  }

  if (configTasks.length > 0) {
    await Promise.all(configTasks)
  }
}

async function initFiles(): Promise<void> {
  const copy = async (file: string): Promise<void> => {
    const targetPath = path.join(mihomoWorkDir(), file)
    const sourcePath = path.join(resourcesFilesDir(), file)
    if (!existsSync(targetPath) && existsSync(sourcePath)) {
      await cp(sourcePath, targetPath, { recursive: true })
    }
  }
  await Promise.all(GEO_FILES.map(copy))
  await removeUnusedMetadb(mihomoWorkDir())
  await linkGeoFiles(mihomoTestDir())
}

async function cleanup(): Promise<void> {
  // update cache
  const files = await readdir(dataDir())
  for (const file of files) {
    if (file.endsWith('.exe') || file.endsWith('.pkg') || file.endsWith('.7z')) {
      try {
        await rm(path.join(dataDir(), file))
      } catch {
        // ignore
      }
    }
  }
}

async function migration(): Promise<void> {
  await removeLegacyControledMihomoKeys()
  const appConfig = await getAppConfig()
  const mihomoConfig = await getControledMihomoConfig()

  const mihomoConfigPatch: Partial<MihomoConfig> = {}

  for (const key in defaultControledMihomoConfig) {
    if (
      !(key in mihomoConfig) &&
      defaultControledMihomoConfig[key as keyof MihomoConfig] !== undefined
    ) {
      ;(mihomoConfigPatch as Record<string, unknown>)[key] =
        defaultControledMihomoConfig[key as keyof MihomoConfig]
    }
  }

  // Remove deprecated settings.
  if (mihomoConfig['external-controller-pipe' as keyof MihomoConfig]) {
    mihomoConfigPatch['external-controller-pipe' as keyof MihomoConfig] = undefined as never
  }
  if (mihomoConfig['external-controller-unix' as keyof MihomoConfig]) {
    mihomoConfigPatch['external-controller-unix' as keyof MihomoConfig] = undefined as never
  }

  if (mihomoConfig['external-controller'] === undefined) {
    mihomoConfigPatch['external-controller'] = ''
  }

  // Direct mode was removed (a shortcut was the last way into it, the removed pause on listed
  // Wi-Fi networks switched to it too), so a core left in it goes back to rule mode
  if ((mihomoConfig.mode as string) === 'direct') {
    mihomoConfigPatch.mode = 'rule'
  }

  if (Object.keys(mihomoConfigPatch).length > 0) {
    await patchControledMihomoConfig(mihomoConfigPatch)
  }

  const appConfigPatch: Partial<AppConfig> = {}
  // Keep the user's profiles and rules when returning from an experimental engine.
  if ((appConfig.core as string) === 'meow') appConfigPatch.core = 'mihomo'

  for (const key in defaultConfig) {
    if (!(key in appConfig) && defaultConfig[key as keyof AppConfig] !== undefined) {
      ;(appConfigPatch as Record<string, unknown>)[key] = defaultConfig[key as keyof AppConfig]
    }
  }

  if (process.platform === 'darwin' && appConfig.autoLightweight === undefined) {
    appConfigPatch.autoLightweightMode = 'status'
  }

  // Before customPorts existed, a port that differs from the default was set by the user
  if (appConfig.customPorts === undefined) {
    appConfigPatch.customPorts = PORT_KEYS.filter(
      (key) => key in mihomoConfig && mihomoConfig[key] !== defaultControledMihomoConfig[key]
    )
  }

  // Settings of removed features
  const legacyAppKeys = [
    'controlDns',
    'controlSniff',
    'controlTun',
    'hosts',
    'disableLoopbackDetector',
    'disableEmbedCA',
    'disableSystemCA',
    'disableNftables',
    'safePaths',
    'envType',
    'mihomoCpuPriority',
    'userAgent',
    'useHotReloadProfile',
    'autoSetDNSMode',
    'profileDisplayDate',
    'encryptedPassword',
    'homeCardStatus',
    'proxyCardStatus',
    'profileCardStatus',
    'connectionCardStatus',
    'ruleCardStatus',
    'logCardStatus',
    'resourceCardStatus',
    'mihomoCoreCardStatus',
    'sysproxyCardStatus',
    'tunCardStatus',
    'proxyCols',
    'proxyDisplayLayout',
    'groupDisplayLayout',
    'delayTestUrl',
    'delayTestConcurrency',
    'delayTestTimeout',
    'connectionInterval',
    'displayIcon',
    'displayAppName',
    'pauseSSID',
    'showFloatingWindow',
    'spinFloatingIcon',
    'showFloatingWindowShortcut',
    'directModeShortcut'
  ]
  for (const key of legacyAppKeys) {
    if (key in appConfig) (appConfigPatch as Record<string, unknown>)[key] = undefined
  }
  // The floating window was removed; electron-window-state kept its position here
  await rm(path.join(app.getPath('userData'), 'floating-window-state.json'), { force: true })

  // The DNS method became automatic: only an explicit «Не менять» keeps the switch off. Unset,
  // older versions left the DNS alone but still saved it, and restoring that could overwrite it.
  if (appConfig.setSystemDns === undefined) {
    const { autoSetDNSMode } = appConfig as { autoSetDNSMode?: string }
    appConfigPatch.setSystemDns = autoSetDNSMode !== 'none'
    const dnsWasChanged = autoSetDNSMode === 'exec' || autoSetDNSMode === 'service'
    if (!dnsWasChanged && appConfig.originDNS) appConfigPatch.originDNS = undefined
  }

  // The method of writing the system proxy became automatic too
  const legacySysProxy = appConfig.sysProxy as ISysProxyConfig & { settingMode?: string }
  if (legacySysProxy && 'settingMode' in legacySysProxy) {
    appConfigPatch.sysProxy = { ...legacySysProxy, settingMode: undefined } as ISysProxyConfig
  }

  // Only a subscription's `custom-css` styles the app now, so a theme the user picked goes
  const { current, items = [] } = await getProfileConfig()
  const profileCss = items.find((item) => item.id === current)?.customCss || 'default.css'
  if ((appConfig.customTheme ?? 'default.css') !== profileCss) {
    appConfigPatch.customTheme = profileCss
  }

  // Before customGeo existed, a geo setting that differs from the default was set by the user
  if (appConfig.customGeo === undefined) {
    appConfigPatch.customGeo = GEO_KEYS.filter((key) => {
      const value = geoSetting(mihomoConfig, key)
      return value !== undefined && value !== geoSetting(defaultControledMihomoConfig, key)
    })
  }

  // From 1.7.0 the core runs through the service on Windows, for everyone once. Not the portable
  // build: the service would run a binary any user can replace.
  if (process.platform === 'win32' && appConfig.serviceModeMigrated === undefined) {
    appConfigPatch.serviceModeMigrated = true
    if (!isPortable()) appConfigPatch.corePermissionMode = 'service'
  }
  if (isPortable() && appConfig.corePermissionMode === 'service') {
    appConfigPatch.corePermissionMode = 'elevated'
  }

  // Migrate: the old sysProxy.enable toggle now maps to the new proxyMode toggle.
  // sysProxy.enable becomes a sub-toggle (default ON) that only writes proxy to the OS.
  const legacyAppConfig = appConfig as Partial<AppConfig>
  if (!('proxyMode' in legacyAppConfig)) {
    appConfigPatch.proxyMode = legacyAppConfig.sysProxy?.enable ?? false
    if (!legacyAppConfig.sysProxy?.enable) {
      appConfigPatch.sysProxy = {
        ...(legacyAppConfig.sysProxy ?? {}),
        ...appConfigPatch.sysProxy,
        enable: true
      }
    }
  }

  if (Object.keys(appConfigPatch).length > 0) {
    await patchAppConfig(appConfigPatch)
  }
}

function initDeeplink(): void {
  if (process.defaultApp) {
    if (process.argv.length >= 2) {
      app.setAsDefaultProtocolClient('clash', process.execPath, [path.resolve(process.argv[1])])
      app.setAsDefaultProtocolClient('mihomo', process.execPath, [path.resolve(process.argv[1])])
      app.setAsDefaultProtocolClient('koala-clash', process.execPath, [
        path.resolve(process.argv[1])
      ])
    }
  } else {
    app.setAsDefaultProtocolClient('clash')
    app.setAsDefaultProtocolClient('mihomo')
    app.setAsDefaultProtocolClient('koala-clash')
  }
}

export async function init(): Promise<void> {
  await initDirs()
  await Promise.all([initConfig(), initFiles()])
  try {
    await migrateFromOldApp()
  } catch {
    // migration failure should not block app startup
  }
  await migration()

  const [appConfig] = await Promise.all([
    getAppConfig(),
    initKeyManager(),
    cleanup().catch(() => {
      // ignore
    })
  ])
  // Archiving can take a while and nothing at startup depends on it
  cleanupLogs().catch(() => {})

  const {
    sysProxy,
    proxyMode = false,
    onlyActiveDevice = false,
    networkDetection = false
  } = appConfig
  const writeSysProxy = proxyMode && sysProxy.enable

  const initTasks: Promise<void>[] = []

  if (networkDetection) {
    initTasks.push(startNetworkDetection())
  }

  // Setting or clearing the system proxy runs external tools, and neither the window nor the
  // core waits for it, so it no longer delays the first window
  void (async (): Promise<void> => {
    try {
      if (writeSysProxy) {
        await startPacServer()
      }
      await triggerSysProxy(writeSysProxy, onlyActiveDevice)
    } catch {
      // ignore
    }
  })()

  await Promise.all(initTasks)

  initDeeplink()
}
