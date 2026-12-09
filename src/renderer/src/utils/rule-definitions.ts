import { platform } from '@renderer/utils/init'

// Rule types the editor offers, after https://wiki.metacubex.one/config/rules/
// `common` ones come first in the picker, the rest under "other conditions".

export interface RuleDefinition {
  type: string
  example: string
  common?: boolean
  noResolve?: boolean
  src?: boolean
  validate?: (value: string) => boolean
  // turns what was typed or pasted into the value the rule needs
  normalize?: (value: string) => string
}

const domainPattern =
  /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.[a-zA-Z]{2,}$/

const isDomain = (value: string): boolean =>
  (value.length <= 253 && domainPattern.test(value)) ||
  ['localhost', 'local', 'localdomain'].includes(value.toLowerCase())

const isRegex = (value: string): boolean => {
  try {
    new RegExp(value)
    return true
  } catch {
    return false
  }
}

const isPort = (value: string): boolean =>
  /^(?:[1-9]\d{0,3}|[1-5]\d{4}|6[0-4]\d{3}|65[0-4]\d{2}|655[0-2]\d|6553[0-5])$/.test(value)

const ipv4 =
  /^(?:(?:[1-9]?[0-9]|1[0-9][0-9]|2(?:[0-4][0-9]|5[0-5]))\.){3}(?:[1-9]?[0-9]|1[0-9][0-9]|2(?:[0-4][0-9]|5[0-5]))$/
const ipv6 =
  /^([0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{1,4}){7}|::|:(?::[0-9a-fA-F]{1,4}){1,6}|[0-9a-fA-F]{1,4}:(?::[0-9a-fA-F]{1,4}){1,5}|(?:[0-9a-fA-F]{1,4}:){2}(?::[0-9a-fA-F]{1,4}){1,4}|(?:[0-9a-fA-F]{1,4}:){3}(?::[0-9a-fA-F]{1,4}){1,3}|(?:[0-9a-fA-F]{1,4}:){4}(?::[0-9a-fA-F]{1,4}){1,2}|(?:[0-9a-fA-F]{1,4}:){5}:[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,6}:)$/

const isCidr = (value: string): boolean => {
  const [ip, bits, ...rest] = value.split('/')
  if (rest.length || bits === undefined || !/^\d{1,3}$/.test(bits)) return false
  if (ipv4.test(ip)) return Number(bits) <= 32
  if (ipv6.test(ip)) return Number(bits) <= 128
  return false
}

// a bare address becomes a single-address network
const toCidr = (value: string): string => {
  const v = value.trim()
  if (ipv4.test(v)) return `${v}/32`
  if (ipv6.test(v)) return `${v}/128`
  return v
}

// "https://www.example.com/page" → "www.example.com"
const toHost = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/[/?#:].*$/, '')

const isNumber = (value: string): boolean => /^\d+$/.test(value)

// mihomo's logical rules: "((TYPE,value),(TYPE,value))"
const countClauses = (value: string): number => {
  const body = value.trim().replace(/^\((.*)\)$/s, '$1')
  let depth = 0
  let count = 0
  for (const char of body) {
    if (char === '(') {
      if (depth === 0) count++
      depth++
    } else if (char === ')') depth--
  }
  return depth === 0 ? count : 0
}

export const ruleDefinitions: RuleDefinition[] = [
  {
    type: 'DOMAIN-SUFFIX',
    example: 'example.com',
    common: true,
    validate: isDomain,
    normalize: (v) => toHost(v).replace(/^www\./, '')
  },
  { type: 'DOMAIN', example: 'example.com', common: true, validate: isDomain, normalize: toHost },
  {
    type: 'DOMAIN-KEYWORD',
    example: 'example',
    common: true,
    validate: (v) => v.length > 0 && !/[,\s]/.test(v)
  },
  {
    type: 'PROCESS-NAME',
    example: platform === 'win32' ? 'chrome.exe' : 'Telegram',
    common: true
  },
  {
    type: 'IP-CIDR',
    example: '192.168.0.0/16',
    common: true,
    noResolve: true,
    src: true,
    validate: isCidr,
    normalize: toCidr
  },
  {
    type: 'GEOIP',
    example: 'RU',
    common: true,
    noResolve: true,
    src: true,
    normalize: (v) => (/^[a-z]{2}$/i.test(v.trim()) ? v.trim().toUpperCase() : v.trim())
  },
  { type: 'GEOSITE', example: 'youtube', common: true },
  { type: 'RULE-SET', example: 'providername', common: true, noResolve: true, src: true },
  { type: 'DOMAIN-REGEX', example: '^(.*\\.)?example\\.com$', validate: isRegex },
  { type: 'DOMAIN-WILDCARD', example: '*.example.com' },
  {
    type: 'IP-CIDR6',
    example: '2620:0:2d0:200::7/32',
    noResolve: true,
    src: true,
    validate: isCidr,
    normalize: toCidr
  },
  { type: 'IP-SUFFIX', example: '8.8.8.8/24', noResolve: true, src: true, validate: isCidr },
  { type: 'IP-ASN', example: '13335', noResolve: true, src: true, validate: isNumber },
  { type: 'SRC-GEOIP', example: 'RU' },
  { type: 'SRC-IP-ASN', example: '9808', validate: isNumber },
  { type: 'SRC-IP-CIDR', example: '192.168.1.201/32', validate: isCidr, normalize: toCidr },
  { type: 'SRC-IP-SUFFIX', example: '192.168.1.201/8', validate: isCidr },
  { type: 'DST-PORT', example: '443', validate: isPort },
  { type: 'SRC-PORT', example: '7777', validate: isPort },
  { type: 'IN-PORT', example: '7890', validate: isPort },
  {
    type: 'PROCESS-PATH',
    example:
      platform === 'win32'
        ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
        : '/usr/bin/wget'
  },
  // the core uses Go regular expressions ((?i) and the like), so these are not checked here
  { type: 'PROCESS-NAME-REGEX', example: '.*telegram.*' },
  {
    type: 'PROCESS-PATH-REGEX',
    example: platform === 'win32' ? '(?i).*Application\\chrome.*' : '.*bin/wget'
  },
  {
    type: 'NETWORK',
    example: 'udp',
    validate: (v) => ['tcp', 'udp'].includes(v.toLowerCase()),
    normalize: (v) => v.trim().toLowerCase()
  },
  { type: 'UID', example: '1001', validate: isNumber },
  { type: 'DSCP', example: '4', validate: isNumber },
  { type: 'IN-TYPE', example: 'SOCKS/HTTP' },
  { type: 'IN-USER', example: 'mihomo' },
  { type: 'IN-NAME', example: 'ss' },
  { type: 'SUB-RULE', example: '(NETWORK,tcp)' },
  {
    type: 'AND',
    example: '((DOMAIN,example.com),(NETWORK,UDP))',
    validate: (v) => countClauses(v) >= 2
  },
  {
    type: 'OR',
    example: '((NETWORK,UDP),(DOMAIN,example.com))',
    validate: (v) => countClauses(v) >= 2
  },
  { type: 'NOT', example: '((DOMAIN,example.com))', validate: (v) => countClauses(v) >= 1 }
]

const byType = new Map(ruleDefinitions.map((d) => [d.type, d]))

export const ruleDefinition = (type: string): RuleDefinition | undefined => byType.get(type)

export type ValueCheck = { value: string; error?: 'empty' | 'invalid' }

export const checkRuleValue = (type: string, raw: string): ValueCheck => {
  const def = byType.get(type)
  const value = (def?.normalize ?? ((v: string) => v.trim()))(raw)
  if (!value) return { value, error: 'empty' }
  if (def?.validate && !def.validate(value)) return { value, error: 'invalid' }
  return { value }
}
