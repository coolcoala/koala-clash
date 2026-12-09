import { useCallback, useMemo } from 'react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import { mihomoRuleProviders } from '@renderer/utils/ipc'
import {
  isLogicalRule,
  normalizeRuleType,
  parseLogicalPayload,
  ruleTarget,
  RuleTarget,
  ruleTypeKey
} from '@renderer/utils/rule-text'

export interface RuleText {
  // what the rule catches: a domain, an app, "Россия", "WhatsApp, TCP, порт 80"
  value: string
  // the condition in words, with the size of a set or category when known
  condition: string
  // where the traffic goes: a group name, "Напрямую" or "Блокируется"
  target: string
  kind: RuleTarget
}

// Builds the words shown for a rule. Rule provider sizes come from the same request as the
// resources page, so the cache is shared.
export const useRuleText = (): ((rule: ControllerRulesDetail) => RuleText) => {
  const { t, i18n } = useTranslation()
  const { data: providers } = useSWR('mihomoRuleProviders', mihomoRuleProviders)
  const regions = useMemo(() => {
    try {
      return new Intl.DisplayNames(i18n.language, { type: 'region' })
    } catch {
      return undefined
    }
  }, [i18n.language])

  return useCallback(
    (rule: ControllerRulesDetail): RuleText => {
      const count = (key: string, n: number): string =>
        t(key, { count: n, formatted: n.toLocaleString(i18n.language) })

      const valueOf = (type: string, payload: string): string => {
        const key = normalizeRuleType(type)
        if (key === 'geoip' || key === 'srcgeoip') {
          if (/^[a-z]{2}$/i.test(payload)) return regions?.of(payload.toUpperCase()) ?? payload
          if (['private', 'lan'].includes(payload.toLowerCase()))
            return t('pages.rules.privateNetworks')
          return payload
        }
        if ((key === 'ipasn' || key === 'srcipasn') && /^\d+$/.test(payload)) return `AS${payload}`
        if (key === 'network') return payload.toUpperCase()
        if (key === 'dstport') return t('pages.rules.port', { port: payload })
        return payload
      }

      const sizeOf = (): string | undefined => {
        const key = normalizeRuleType(rule.type)
        if (key === 'geosite' && rule.size > 0) return count('pages.rules.domainCount', rule.size)
        if (key === 'geoip' && rule.size > 0) return count('pages.rules.networkCount', rule.size)
        if (key !== 'ruleset') return undefined
        const provider = providers?.providers[rule.payload]
        if (!provider) return undefined
        const behavior = provider.behavior.toLowerCase()
        if (behavior === 'domain') return count('pages.rules.domainCount', provider.ruleCount)
        if (behavior === 'ipcidr') return count('pages.rules.networkCount', provider.ruleCount)
        return count('resources.ruleCount', provider.ruleCount)
      }

      let value = rule.payload
      if (isLogicalRule(rule.type)) {
        const clauses = parseLogicalPayload(rule.payload)
        if (clauses) {
          value = clauses
            .map((c) => valueOf(c.type, c.payload))
            .join(t('pages.rules.clauseSeparator'))
        }
      } else {
        value = valueOf(rule.type, rule.payload)
      }

      const typeKey = ruleTypeKey(rule.type, rule.payload)
      const label = typeKey ? t(`pages.rules.types.${typeKey}`) : rule.type
      const size = sizeOf()
      const kind = ruleTarget(rule.proxy)

      return {
        value,
        condition: size ? `${label}${t('pages.rules.detailSeparator')}${size}` : label,
        target:
          kind === 'direct'
            ? t('pages.rules.direct')
            : kind === 'reject'
              ? t('pages.rules.reject')
              : rule.proxy,
        kind
      }
    },
    [t, i18n.language, providers, regions]
  )
}
