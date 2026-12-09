interface AppVersion {
  version: string
  changelog: string
}

interface ISysProxyConfig {
  enable: boolean
  host?: string
  mode?: SysProxyMode
  bypass?: string[]
  pacScript?: string
  settingMode?: 'exec' | 'service'
  // Only with settingMode 'service': the service restores the setting when something changes it
  guard?: boolean
}

// How node latency is shown: `ping` as a number, `indicator` as a coloured dot
type PingDisplay = 'ping' | 'indicator'

interface AppConfig {
  core: 'mihomo' | 'mihomo-alpha'
  corePermissionMode?: 'elevated' | 'service'
  // Set once 1.7.0 has moved Windows to the service, so a user can switch back for good
  serviceModeMigrated?: boolean
  elevationDeclined?: boolean
  serviceAuthKey?: string
  proxyDisplayOrder: 'default' | 'delay' | 'name'
  proxyDisplayLayout: 'hidden' | 'single' | 'double'
  groupDisplayLayout: 'hidden' | 'single' | 'double'
  profileDisplayDate?: 'expire' | 'update'
  envType?: ('bash' | 'cmd' | 'powershell' | 'nushell')[]
  proxyCols: 'auto' | '1' | '2' | '3' | '4'
  connectionDirection: 'asc' | 'desc'
  connectionOrderBy: 'time' | 'upload' | 'download' | 'uploadSpeed' | 'downloadSpeed' | 'process'
  connectionListMode?: 'classic' | 'process'
  connectionViewMode?: 'list' | 'table'
  connectionTableColumns?: string[]
  connectionTableColumnWidths?: Record<string, number>
  connectionTableSortColumn?: string
  connectionTableSortDirection?: 'asc' | 'desc'
  connectionInterval?: number
  spinFloatingIcon?: boolean
  disableTray?: boolean
  showFloatingWindow?: boolean
  connectionCardStatus?: CardStatus
  logCardStatus?: CardStatus
  pauseSSID?: string[]
  mihomoCoreCardStatus?: CardStatus
  profileCardStatus?: CardStatus
  proxyCardStatus?: CardStatus
  resourceCardStatus?: CardStatus
  ruleCardStatus?: CardStatus
  sysproxyCardStatus?: CardStatus
  tunCardStatus?: CardStatus
  homeCardStatus?: CardStatus
  autoLightweight?: boolean
  autoLightweightDelay?: number
  autoLightweightMode?: 'core' | 'tray'
  mihomoCpuPriority?: Priority
  diffWorkDir?: boolean
  autoSetDNSMode?: 'none' | 'exec' | 'service'
  originDNS?: string
  useWindowFrame: boolean
  proxyInTray: boolean
  appTheme: AppTheme
  customTheme?: string
  autoCheckUpdate: boolean
  silentStart: boolean
  autoCloseConnection: boolean
  expandProxyGroups?: boolean
  pingDisplay?: PingDisplay
  sysProxy: ISysProxyConfig
  proxyMode: boolean
  maxLogDays: number
  userAgent?: string
  delayTestConcurrency?: number
  delayTestUrl?: string
  delayTestTimeout?: number
  encryptedPassword?: number[]
  // ports the user set in the app settings; the others follow the profile when it declares them
  customPorts?: MihomoPortKey[]
  // true when the user set the log level in the app settings; otherwise it follows the profile when it declares one
  customLogLevel?: boolean
  // geo settings the user set in the app; the others follow the profile when it declares them
  customGeo?: MihomoGeoKey[]
  useDockIcon?: boolean
  useCustomTrayMenu?: boolean
  showWindowShortcut?: string
  showFloatingWindowShortcut?: string
  triggerSysProxyShortcut?: string
  triggerTunShortcut?: string
  ruleModeShortcut?: string
  globalModeShortcut?: string
  directModeShortcut?: string
  restartAppShortcut?: string
  quitWithoutCoreShortcut?: string
  onlyActiveDevice?: boolean
  networkDetection?: boolean
  networkDetectionBypass?: string[]
  networkDetectionInterval?: number
  displayIcon?: boolean
  displayAppName?: boolean
  disableGPU: boolean
  mainSwitchMode?: 'tun' | 'sysproxy'
  useHotReloadProfile?: boolean
}

interface ProfileConfig {
  current?: string
  items: ProfileItem[]
}

interface ProfileItem {
  id: string
  type: 'remote' | 'local'
  name: string
  // the user named the profile, so the `profile-title` header no longer renames it
  customName?: boolean
  url?: string // remote
  ua?: string // remote
  file?: string // local
  // minutes between automatic updates; 0 or autoUpdate: false means manual
  interval?: number
  // minutes, from the subscription's `profile-update-interval` header
  providerInterval?: number
  // the user picked the interval in the app, so the header no longer replaces it
  customInterval?: boolean
  home?: string
  homeName?: string
  updated?: number
  useProxy?: boolean
  extra?: SubscriptionUserInfo
  // older versions: the interval came from the header (replaced by providerInterval on the next update)
  locked?: boolean
  autoUpdate?: boolean
  announce?: string
  logo?: string
  supportUrl?: string
  globalMode?: boolean
  expandProxyGroups?: boolean
  // from the `ping-display` header; while set it replaces the app setting of the same name
  pingDisplay?: PingDisplay
  customCss?: string
}

interface SubscriptionUserInfo {
  upload: number
  download: number
  total: number
  expire: number
}

type CoreErrorReason = 'binary-missing' | 'config-invalid' | 'crashed'

interface CoreState {
  status: 'starting' | 'running' | 'stopped' | 'error'
  // `at` identifies the failure, so the UI can tell a new one from one the user already closed
  error?: { reason: CoreErrorReason; detail: string; at: number }
}
