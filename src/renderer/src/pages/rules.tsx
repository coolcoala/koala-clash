import BasePage from '@renderer/components/base/base-page'
import RuleItem, { RuleTargetLabel, ruleColumns } from '@renderer/components/rules/rule-item'
import { useRuleText } from '@renderer/components/rules/use-rule-text'
import { useScrollbarWidth } from '@renderer/components/rules/use-scrollbar-width'
import RulesEditor from '@renderer/components/rules/rules-editor'
import ConnectionsEmpty from '@renderer/components/connections/connections-empty'
import { Virtuoso } from 'react-virtuoso'
import { useMemo, useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@renderer/components/ui/input-group'
import { useRules } from '@renderer/hooks/use-rules'
import { useProfileConfig } from '@renderer/hooks/use-profile-config'
import { useOutboundMode } from '@renderer/hooks/use-outbound-mode'
import { useRulesDraftStore } from '@renderer/store/rules-draft-store'
import { useSkippedRules } from '@renderer/hooks/use-skipped-rules'
import { includesIgnoreCase } from '@renderer/utils/includes'
import { isMatchRule } from '@renderer/utils/rule-text'
import { useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/utils'
import { useNavigate } from 'react-router-dom'
import { Database, ListX, Pencil, SearchX, TriangleAlert, X } from 'lucide-react'

const Rules: React.FC = () => {
  const editing = useRulesDraftStore((s) => s.draft !== null)
  return editing ? <RulesEditor /> : <RulesView />
}

const RulesView: React.FC = () => {
  const { t } = useTranslation()
  const { rules } = useRules()
  const { profileConfig } = useProfileConfig()
  const { mode, setMode } = useOutboundMode()
  const ruleText = useRuleText()
  const openDraft = useRulesDraftStore((s) => s.open)
  const skipped = useSkippedRules()
  const [filter, setFilter] = useState('')
  const [scrollerRef, scrollbar] = useScrollbarWidth()
  const navigate = useNavigate()

  const items = useMemo(
    () => (rules?.rules ?? []).map((rule, pos) => ({ rule, pos, text: ruleText(rule) })),
    [rules, ruleText]
  )
  // MATCH closes the list: it is pinned under it as "everything else"
  const fallback = useMemo(() => items.find((i) => isMatchRule(i.rule.type)), [items])
  const shown = useMemo(() => {
    const body = items.filter((i) => !isMatchRule(i.rule.type))
    if (filter === '') return body
    return body.filter(({ rule, text }) =>
      [rule.payload, rule.type, rule.proxy, text.value, text.condition, text.target].some((s) =>
        includesIgnoreCase(s, filter)
      )
    )
  }, [items, filter])

  // a profile of a single MATCH has nothing to list above "everything else"
  const emptyState =
    filter === '' && fallback ? null : filter !== '' ? (
      <ConnectionsEmpty
        icon={SearchX}
        title={t('pages.rules.emptyFilterTitle')}
        description={t('pages.rules.emptyFilterDescription')}
        action={{ label: t('pages.rules.clearFilter'), onClick: () => setFilter('') }}
      />
    ) : (
      <ConnectionsEmpty icon={ListX} title={t('pages.rules.emptyTitle')} />
    )

  return (
    <BasePage
      title={t('pages.rules.title')}
      contentClassName="flex flex-col overflow-hidden"
      header={
        <>
          {profileConfig?.current && (
            <Button
              size="icon-sm"
              variant="ghost"
              className="app-nodrag"
              title={t('profile.editRule')}
              aria-label={t('profile.editRule')}
              onClick={() => {
                if (profileConfig?.current) openDraft(profileConfig.current, '/rules')
              }}
            >
              <Pencil className="size-4" />
            </Button>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            className="app-nodrag"
            title={t('pages.resources.title')}
            aria-label={t('pages.resources.title')}
            onClick={() => navigate('/resources')}
          >
            <Database className="text-lg" />
          </Button>
        </>
      }
    >
      {skipped.length > 0 && profileConfig?.current && (
        <div
          role="status"
          className="mx-2 mb-2 flex shrink-0 items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
        >
          <TriangleAlert className="size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1">{t('pages.rules.brokenRules')}</span>
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              if (profileConfig?.current) {
                openDraft(profileConfig.current, '/rules', { onlyBroken: true })
              }
            }}
          >
            {t('pages.rules.fix')}
          </Button>
        </div>
      )}
      {mode && mode !== 'rule' && (
        <div
          role="status"
          className="mx-2 mb-2 flex shrink-0 items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
        >
          <TriangleAlert className="size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1">
            {mode === 'global'
              ? t('pages.rules.globalModeNotice')
              : t('pages.rules.directModeNotice')}
          </span>
          <Button size="xs" variant="outline" onClick={() => setMode('rule')}>
            {t('pages.rules.switchToRuleMode')}
          </Button>
        </div>
      )}
      <div className="flex shrink-0 px-2 pb-2">
        <InputGroup className="h-8">
          <InputGroupInput
            className="h-8 text-sm"
            value={filter}
            placeholder={t('common.filter')}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setFilter('')}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              variant="ghost"
              className={filter ? '' : 'pointer-events-none opacity-0'}
              disabled={!filter}
              aria-label={t('pages.rules.clearFilter')}
              onClick={() => setFilter('')}
            >
              <X className="text-base" />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>
      {rules && (
        <div className="mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-stroke bg-card/50 shadow-sm backdrop-blur-xl">
          <div className="min-h-0 flex-1">
            {shown.length > 0 ? (
              <Virtuoso
                className="custom-scrollbar [scrollbar-gutter:stable]"
                scrollerRef={(el) => scrollerRef(el instanceof HTMLElement ? el : null)}
                data={shown}
                computeItemKey={(_, item) => item.pos}
                itemContent={(i, item) => (
                  <RuleItem rule={item.rule} text={item.text} first={i === 0} />
                )}
              />
            ) : (
              emptyState
            )}
          </div>
          {fallback && (
            <div
              title={t('pages.rules.everythingElseHint')}
              // the list's scrollbar is beside the rows, not beside this row
              style={{ paddingRight: `calc(0.75rem + ${scrollbar}px)` }}
              className={cn(
                'grid h-11 shrink-0 items-center gap-x-3 border-t border-stroke bg-card/40 px-3',
                ruleColumns
              )}
            >
              <span className="truncate text-sm font-medium">
                {t('pages.rules.everythingElse')}
              </span>
              <RuleTargetLabel end kind={fallback.text.kind} label={fallback.text.target} />
            </div>
          )}
        </div>
      )}
    </BasePage>
  )
}

export default Rules
