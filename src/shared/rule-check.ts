// Which own rules the core would refuse: a target the profile no longer defines (a renamed
// group), or a rule set it has no provider for. mihomo rejects the whole config over one such
// line, so the config is built without them (src/main/core/factory.ts) and the rules editor
// marks them. Shared by both so they agree on what is broken.

export interface RuleProblem {
  kind: 'target' | 'ruleSet'
  name: string
}

export interface RuleScope {
  targets: Set<string>
  ruleSets: Set<string>
  subRules: Set<string>
}

// registered by mihomo itself (config/config.go, parseProxies); GLOBAL is always there too
const builtinTargets = new Set([
  'DIRECT',
  'REJECT',
  'REJECT-DROP',
  'COMPATIBLE',
  'PASS',
  'PASS-RULE',
  'GLOBAL'
])

export const ruleScopeOf = (profile: unknown): RuleScope => {
  const p = (profile && typeof profile === 'object' ? profile : {}) as Record<string, unknown>
  const names = (key: string): string[] => {
    const list = p[key]
    if (!Array.isArray(list)) return []
    return list
      .map((entry) => (entry as Record<string, unknown> | null)?.name)
      .filter((name): name is string => typeof name === 'string' && name !== '')
  }
  const keys = (key: string): string[] => {
    const map = p[key]
    return map && typeof map === 'object' && !Array.isArray(map) ? Object.keys(map) : []
  }
  return {
    targets: new Set([...names('proxies'), ...names('proxy-groups')]),
    ruleSets: new Set(keys('rule-providers')),
    subRules: new Set(keys('sub-rules'))
  }
}

// rules whose payload may hold commas; mihomo takes their target from the end
const payloadWithCommas = new Set([
  'NOT',
  'OR',
  'AND',
  'SUB-RULE',
  'DOMAIN-REGEX',
  'PROCESS-NAME-REGEX',
  'PROCESS-PATH-REGEX'
])

// A rule line without an offset, read the way mihomo reads it (rules/common/base.go,
// ParseRulePayload): split at every comma, MATCH has the target second
export const ruleProblem = (line: string, scope: RuleScope): RuleProblem | undefined => {
  const items = line.split(',').map((s) => s.trim())
  const type = (items[0] ?? '').toUpperCase()
  let target: string
  let payload: string
  if (type === 'MATCH') {
    target = items[1] ?? ''
    payload = ''
  } else if (payloadWithCommas.has(type)) {
    target = items[items.length - 1] ?? ''
    payload = items.slice(1, -1).join(',')
  } else {
    payload = items[1] ?? ''
    target = items[2] ?? ''
  }

  if (!builtinTargets.has(target) && !scope.targets.has(target)) {
    if (type !== 'SUB-RULE' || !scope.subRules.has(target)) return { kind: 'target', name: target }
  }

  // a rule set named directly, or inside AND / OR / NOT
  const sets =
    type === 'RULE-SET'
      ? [payload]
      : [...payload.matchAll(/\(\s*RULE-SET\s*,\s*([^,()\s]+)/gi)].map((m) => m[1])
  const missing = sets.find((name) => !scope.ruleSets.has(name))
  return missing === undefined ? undefined : { kind: 'ruleSet', name: missing }
}
