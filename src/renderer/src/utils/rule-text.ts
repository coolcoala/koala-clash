// Turns rules as the core reports them (GET /rules) into words for the rules page.
// The core names types in CamelCase (DomainSuffix, GeoIP, RuleSet, Match); profiles and older
// cores use the config spelling (DOMAIN-SUFFIX, GEOIP). Both reduce to the same key.

export type RuleTarget = 'proxy' | 'direct' | 'reject'

const typeKeys: Record<string, string> = {
  domain: 'domain',
  domainsuffix: 'domainSuffix',
  domainkeyword: 'domainKeyword',
  domainregex: 'domainRegex',
  domainwildcard: 'domainWildcard',
  geosite: 'geosite',
  srcgeoip: 'srcGeoip',
  ipasn: 'ipAsn',
  srcipasn: 'srcIpAsn',
  ipcidr: 'ipCidr',
  ipcidr6: 'ipCidr',
  srcipcidr: 'srcIpCidr',
  dstport: 'dstPort',
  srcport: 'srcPort',
  inport: 'inPort',
  processname: 'processName',
  processpath: 'processPath',
  processnameregex: 'processNameRegex',
  processpathregex: 'processPathRegex',
  ruleset: 'ruleSet',
  network: 'network',
  uid: 'uid',
  dscp: 'dscp',
  subrule: 'subRule',
  subrules: 'subRule',
  and: 'and',
  or: 'or',
  not: 'not'
}

export const normalizeRuleType = (type: string): string => type.toLowerCase().replace(/[-_]/g, '')

export const isMatchRule = (type: string): boolean => normalizeRuleType(type) === 'match'

export const isLogicalRule = (type: string): boolean =>
  ['and', 'or', 'not'].includes(normalizeRuleType(type))

const isCountryCode = (payload: string): boolean => /^[a-z]{2}$/i.test(payload)

// i18n key under pages.rules.types, or undefined when the type has no name of its own
export const ruleTypeKey = (type: string, payload: string): string | undefined => {
  const key = normalizeRuleType(type)
  if (key === 'geoip') return isCountryCode(payload) ? 'geoipCountry' : 'geoipGroup'
  return typeKeys[key]
}

export const ruleTarget = (proxy: string): RuleTarget => {
  const p = proxy.toUpperCase()
  if (p === 'DIRECT') return 'direct'
  if (p === 'REJECT' || p === 'REJECT-DROP') return 'reject'
  return 'proxy'
}

const splitTopLevel = (value: string, separators: string[]): string[] => {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    if (char === '(') depth++
    if (char === ')') depth = Math.max(0, depth - 1)
    const sep = depth === 0 ? separators.find((s) => value.startsWith(s, i)) : undefined
    if (sep) {
      parts.push(current)
      current = ''
      i += sep.length - 1
      continue
    }
    current += char
  }
  parts.push(current)
  return parts.map((p) => p.trim()).filter(Boolean)
}

const isWrapped = (value: string): boolean => {
  if (!value.startsWith('(') || !value.endsWith(')')) return false
  let depth = 0
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++
    if (value[i] === ')') depth--
    if (depth === 0 && i < value.length - 1) return false
  }
  return depth === 0
}

const unwrap = (value: string): string => {
  let result = value.trim()
  while (isWrapped(result)) result = result.slice(1, -1).trim()
  return result
}

export interface RuleClause {
  type: string
  payload: string
}

// The core reports AND/OR/NOT as "((RuleSet,WhatsApp) && (Network,tcp) && (DstPort,80))";
// a profile writes them as "((NETWORK,UDP),(DST-PORT,443))". Returns undefined for anything
// it cannot split into plain "type,value" clauses (nested logic), so the caller shows it as is.
export const parseLogicalPayload = (payload: string): RuleClause[] | undefined => {
  const body = unwrap(unwrap(payload).replace(/^!/, ''))
  // a single clause unwraps down to a bare "type,value"
  const parts = body.includes('(') ? splitTopLevel(body, ['&&', '||', ',']) : [body]
  const clauses: RuleClause[] = []
  for (const part of parts) {
    const inner = unwrap(part.replace(/^!/, ''))
    const comma = inner.indexOf(',')
    if (comma <= 0) return undefined
    const type = inner.slice(0, comma).trim()
    const value = inner.slice(comma + 1).trim()
    if (isLogicalRule(type) || value.includes('(')) return undefined
    clauses.push({ type, payload: value })
  }
  return clauses.length ? clauses : undefined
}
