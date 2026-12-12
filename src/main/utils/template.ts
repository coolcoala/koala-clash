export const defaultConfig: AppConfig = {
  core: 'mihomo',
  silentStart: false,
  appTheme: 'system',
  useWindowFrame: false,
  proxyInTray: true,
  useCustomTrayMenu: false,
  maxLogDays: 7,
  connectionDirection: 'asc',
  connectionOrderBy: 'time',
  proxyDisplayOrder: 'default',
  autoCheckUpdate: true,
  autoCloseConnection: true,
  sysProxy: { enable: true, mode: 'manual' },
  proxyMode: false,
  disableGPU: false,
  autoLightweight: process.platform === 'darwin',
  autoLightweightMode: process.platform === 'darwin' ? 'status' : 'core',
  autoLightweightDelay: process.platform === 'darwin' ? 30 : 60,
  mainSwitchMode: 'tun',
  setSystemDns: true
}

export const defaultControledMihomoConfig: Partial<MihomoConfig> = {
  'external-controller': '',
  'external-ui': '',
  'external-ui-url': 'https://github.com/Zephyruso/zashboard/releases/latest/download/dist.zip',
  'external-controller-cors': {
    'allow-origins': ['https://metacubex.github.io', 'https://board.zash.run.place'],
    'allow-private-network': false
  },
  secret: '',
  mode: 'rule',
  'mixed-port': 7897,
  'socks-port': 0,
  port: 0,
  'redir-port': 0,
  'tproxy-port': 0,
  'log-level': 'info',
  'bind-address': '*',
  'lan-allowed-ips': ['0.0.0.0/0', '::/0'],
  'lan-disallowed-ips': [],
  authentication: [],
  'skip-auth-prefixes': ['127.0.0.1/32'],
  tun: {
    enable: false
  },
  'geo-auto-update': false,
  'geo-update-interval': 24,
  'geodata-mode': false,
  'geox-url': {
    geoip: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip-lite.dat',
    geosite: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geosite.dat',
    mmdb: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip.metadb',
    asn: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/GeoLite2-ASN.mmdb'
  }
}

// The TUN settings used when the profile has no `tun` block of its own
export const defaultTunConfig: MihomoTunConfig = {
  device: process.platform === 'darwin' ? undefined : 'mihomo',
  stack: 'mixed',
  'auto-route': true,
  'auto-redirect': false,
  'auto-detect-interface': true,
  'dns-hijack': ['any:53'],
  'route-exclude-address': [
    '0.0.0.0/8',
    '10.0.0.0/8',
    '100.64.0.0/10',
    '127.0.0.0/8',
    '169.254.0.0/16',
    '172.16.0.0/12',
    '192.0.0.0/24',
    '192.0.2.0/24',
    '192.88.99.0/24',
    '192.168.0.0/16',
    '198.51.100.0/24',
    '203.0.113.0/24',
    '224.0.0.0/3',
    '::/127',
    'fc00::/7',
    'fe80::/10',
    'ff00::/8'
  ],
  mtu: 1500
}

// Used when the profile does not set it: subscriptions rarely do, and process rules need it
export const defaultFindProcessMode: FindProcessMode = 'always'

// The DNS settings used when the profile has no `dns` block of its own
export const defaultDnsConfig: MihomoDNSConfig = {
  enable: true,
  ipv6: true,
  'enhanced-mode': 'fake-ip',
  'fake-ip-range': '198.18.0.1/16',
  'fake-ip-filter': ['*', '+.lan', '+.local', 'time.*.com', 'ntp.*.com', '+.market.xiaomi.com'],
  'use-hosts': false,
  'use-system-hosts': false,
  'default-nameserver': ['tls://1.1.1.1'],
  nameserver: ['https://1.1.1.1/dns-query', 'https://8.8.8.8/dns-query']
}

export const defaultProfileConfig: ProfileConfig = {
  items: []
}

export const defaultProfile: Partial<MihomoConfig> = {
  proxies: [],
  'proxy-groups': [],
  rules: []
}
