import { dump } from 'js-yaml'
import { loadYaml } from './yaml'

// The rules editor's model of a profile's rule file (profiles/<id>.rules.yaml):
//   prepend: rules put before the profile's own ("N,RULE" puts one at position N)
//   append:  rules put after them ("N,RULE" puts one N places from the end)
//   delete:  profile rules switched off, matched by their exact text
// buildDraftData applies the file exactly like generateProfile in src/main/core/factory.ts,
// then pins each own rule to the profile rule that follows it, so it can be moved freely.
// serializeOverrides writes the pins back in a form the same code turns into the same order.

export interface RuleFields {
  type: string
  payload: string
  proxy: string
  params: string[]
}

export interface ProfileRule extends RuleFields {
  index: number
  // the text in the profile, which is what delete entries match
  raw: string
}

export interface OwnRule extends RuleFields {
  id: string
  // index of the profile rule this one sits right before; null puts it after all of them
  before: number | null
}

export interface RulesDraftData {
  profile: ProfileRule[]
  own: OwnRule[]
  off: Set<number>
  // delete entries that match nothing in the profile now; kept so a later update can bring the
  // rule back still switched off
  staleDeletes: string[]
}

export interface RuleOverrides {
  prepend: string[]
  append: string[]
  delete: string[]
}

export type OrderedRule = { own: true; rule: OwnRule } | { own: false; rule: ProfileRule }

let lastId = 0
export const newRuleId = (): string => `own-${Date.now().toString(36)}-${(++lastId).toString(36)}`

// Splits at commas outside parentheses, so logical rules keep their clauses together
export const splitTopLevelCommas = (value: string): string[] => {
  const parts: string[] = []
  let current = ''
  let depth = 0
  for (const char of value) {
    if (char === ',' && depth === 0) {
      parts.push(current)
      current = ''
      continue
    }
    if (char === '(') depth++
    else if (char === ')') depth = Math.max(0, depth - 1)
    current += char
  }
  parts.push(current)
  return parts
}

export const parseRuleLine = (line: string): RuleFields => {
  const [type = '', payload = '', proxy = '', ...params] = splitTopLevelCommas(line).map((p) =>
    p.trim()
  )
  const upper = type.toUpperCase()
  if (upper === 'MATCH') return { type: upper, payload: '', proxy: payload, params: [] }
  return { type: upper, payload, proxy, params: params.filter(Boolean) }
}

export const formatRuleLine = (rule: RuleFields): string =>
  rule.type === 'MATCH'
    ? `MATCH,${rule.proxy}`
    : [rule.type, rule.payload, rule.proxy, ...rule.params].join(',')

const ruleText = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value.trim() ? value : undefined
  // a rule written as a YAML list is joined the same way the core build does
  if (Array.isArray(value)) return value.join(',')
  return undefined
}

const toLines = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(ruleText).filter((s): s is string => !!s) : []

export const parseProfileRuleLines = (profile: unknown): string[] =>
  profile && typeof profile === 'object' ? toLines((profile as Record<string, unknown>).rules) : []

export const builtinTargets = ['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS']

// Proxy groups and single proxies a rule can send traffic to, groups first
export const collectTargets = (profile: unknown): string[] => {
  const names: string[] = []
  if (profile && typeof profile === 'object') {
    for (const key of ['proxy-groups', 'proxies']) {
      const list = (profile as Record<string, unknown>)[key]
      if (!Array.isArray(list)) continue
      for (const entry of list) {
        const name = (entry as Record<string, unknown> | null)?.name
        if (typeof name === 'string' && name) names.push(name)
      }
    }
  }
  return [...new Set(names)]
}

export const parseOverrides = (text: string): RuleOverrides => {
  const data = loadYaml(text) as Record<string, unknown> | null | undefined
  if (data !== null && data !== undefined && (typeof data !== 'object' || Array.isArray(data))) {
    throw new Error('not a mapping')
  }
  return {
    prepend: toLines(data?.prepend),
    append: toLines(data?.append),
    delete: toLines(data?.delete)
  }
}

// "N,RULE" with a number in front, as the core reads it
const splitOffset = (line: string): { offset?: number; rule: string } => {
  const parts = line.split(',')
  if (parts.length >= 3 && parts[0].trim() !== '' && !Number.isNaN(Number(parts[0]))) {
    return { offset: Number.parseInt(parts[0], 10), rule: parts.slice(1).join(',') }
  }
  return { rule: line }
}

type Slot = { own: true; line: string } | { own: false; index: number }

export const buildDraftData = (
  profileLines: string[],
  overrides: RuleOverrides
): RulesDraftData => {
  const profile: ProfileRule[] = profileLines.map((raw, index) => ({
    ...parseRuleLine(raw),
    index,
    raw
  }))

  let slots: Slot[] = profile.map((p) => ({ own: false, index: p.index }))
  const front: Slot[] = []
  for (const line of overrides.prepend) {
    const { offset, rule } = splitOffset(line)
    if (offset === undefined) front.push({ own: true, line: rule })
    else slots.splice(Math.min(offset, slots.length), 0, { own: true, line: rule })
  }
  slots = [...front, ...slots]
  const back: Slot[] = []
  for (const line of overrides.append) {
    const { offset, rule } = splitOffset(line)
    if (offset === undefined) back.push({ own: true, line: rule })
    else
      slots.splice(Math.max(0, slots.length - Math.min(offset, slots.length)), 0, {
        own: true,
        line: rule
      })
  }
  slots = [...slots, ...back]

  const deleted = new Set(overrides.delete)
  const off = new Set(profile.filter((p) => deleted.has(p.raw)).map((p) => p.index))
  const used = new Set(profile.filter((p) => deleted.has(p.raw)).map((p) => p.raw))

  const own: OwnRule[] = []
  let pending: OwnRule[] = []
  for (const slot of slots) {
    if (slot.own) {
      // the core drops an own rule that a delete entry matches, so it never ran
      if (deleted.has(slot.line)) {
        used.add(slot.line)
        continue
      }
      pending.push({ ...parseRuleLine(slot.line), id: newRuleId(), before: null })
    } else {
      pending.forEach((r) => own.push({ ...r, before: slot.index }))
      pending = []
    }
  }
  pending.forEach((r) => own.push(r))

  return { profile, own, off, staleDeletes: overrides.delete.filter((d) => !used.has(d)) }
}

// Own and profile rules in the order the core checks them
export const orderRules = (data: Pick<RulesDraftData, 'profile' | 'own'>): OrderedRule[] => {
  const out: OrderedRule[] = []
  for (const p of data.profile) {
    data.own.filter((r) => r.before === p.index).forEach((rule) => out.push({ own: true, rule }))
    out.push({ own: false, rule: p })
  }
  data.own.filter((r) => r.before === null).forEach((rule) => out.push({ own: true, rule }))
  return out
}

// Pins own rules after a move: each sits before the next profile rule below it
export const repin = (order: OrderedRule[]): OwnRule[] => {
  const own: OwnRule[] = []
  let pending: OwnRule[] = []
  for (const item of order) {
    if (item.own) pending.push(item.rule)
    else {
      pending.forEach((r) => own.push({ ...r, before: item.rule.index }))
      pending = []
    }
  }
  pending.forEach((r) => own.push({ ...r, before: null }))
  return own
}

export const toOverrides = (data: RulesDraftData): RuleOverrides => {
  const { profile } = data
  const first = profile[0]?.index
  const last = profile[profile.length - 1]
  const closesWithMatch = last?.type === 'MATCH'
  const prependFront: string[] = []
  const prependAt: string[] = []
  const append: string[] = []
  let placed = 0

  for (const item of orderRules(data)) {
    if (!item.own) continue
    const r = item.rule
    const line = formatRuleLine(r)
    if (r.before === null) append.push(line)
    else if (r.before === first) prependFront.push(line)
    else if (closesWithMatch && r.before === last.index) {
      // right before the closing MATCH, counted from the end, so it stays there after updates
      append.push(`1,${line}`)
    } else {
      // the core inserts these one by one into the profile's list, so earlier ones count
      prependAt.push(`${r.before + placed},${line}`)
      placed++
    }
  }

  return {
    prepend: [...prependFront, ...prependAt],
    append,
    delete: [
      ...[...data.off].sort((a, b) => a - b).map((i) => profile[i].raw),
      ...data.staleDeletes
    ]
  }
}

export const serializeOverrides = (data: RulesDraftData): string =>
  dump(toOverrides(data), { lineWidth: -1 })

// Older files could put own rules after the profile's closing MATCH, where the core never
// reaches them. The editor shows them above «everything else», so they are pinned there.
export const pinBeforeMatch = (data: RulesDraftData): RulesDraftData => {
  const last = data.profile[data.profile.length - 1]
  if (last?.type !== 'MATCH' || !data.own.some((r) => r.before === null)) return data
  return {
    ...data,
    own: data.own.map((r) => (r.before === null ? { ...r, before: last.index } : r))
  }
}

const ownKey = (r: OwnRule): string => `${formatRuleLine(r)}@${r.before ?? 'end'}`

// How many edits separate two states, for the counter in the header: an added, removed or
// changed own rule counts once, so does each switched profile rule and each reordered spot.
// Content decides, not ids, so undoing an edit or rewriting the same YAML brings it back to 0.
export const countChanges = (from: RulesDraftData, to: RulesDraftData): number => {
  if (serializeOverrides(from) === serializeOverrides(to)) return 0
  const tally = (list: OwnRule[]): Map<string, number> => {
    const m = new Map<string, number>()
    list.forEach((r) => m.set(ownKey(r), (m.get(ownKey(r)) ?? 0) + 1))
    return m
  }
  const a = tally(from.own)
  const b = tally(to.own)
  let added = 0
  let removed = 0
  b.forEach((n, k) => (added += Math.max(0, n - (a.get(k) ?? 0))))
  a.forEach((n, k) => (removed += Math.max(0, n - (b.get(k) ?? 0))))
  let count = Math.max(added, removed)

  const spots = (list: OwnRule[]): Map<string, string[]> => {
    const m = new Map<string, string[]>()
    list.forEach((r) => {
      const key = String(r.before ?? 'end')
      m.set(key, [...(m.get(key) ?? []), formatRuleLine(r)])
    })
    return m
  }
  const sa = spots(from.own)
  const sb = spots(to.own)
  sb.forEach((lines, key) => {
    const before = sa.get(key) ?? []
    const sameSet = [...lines].sort().join('\n') === [...before].sort().join('\n')
    if (sameSet && lines.join('\n') !== before.join('\n')) count++
  })

  from.off.forEach((i) => !to.off.has(i) && count++)
  to.off.forEach((i) => !from.off.has(i) && count++)
  // only stale delete entries changed, through YAML
  return Math.max(1, count)
}
