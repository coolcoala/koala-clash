import React, { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, TriangleAlert, X } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { Switch } from '@renderer/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { RadioGroup } from 'radix-ui'
import { checkRuleValue, ruleDefinition, ruleDefinitions } from '@renderer/utils/rule-definitions'
import { normalizeRuleType, ruleTarget, ruleTypeKey } from '@renderer/utils/rule-text'
import type { OwnRule, RuleFields } from '@renderer/utils/rule-overrides'
import { RuleScope, ruleProblem } from '../../../../shared/rule-check'
import { RuleTargetLabel } from './rule-item'
import ProcessInput from './process-input'

export type RulePlace = 'start' | 'end'

interface Props {
  rule?: OwnRule
  targets: string[]
  ruleSets: string[]
  scope: RuleScope
  onSubmit: (value: RuleFields, place?: RulePlace) => void
  onClose: () => void
}

const typeKeyForPicker = (type: string): string | undefined =>
  normalizeRuleType(type) === 'geoip' ? 'geoipCountry' : ruleTypeKey(type, '')

type RouteKind = 'proxy' | 'direct' | 'reject'

// Options on one shared track, stretched to the panel's width. Like the settings Segmented,
// with a 4px inset so Windows at 125%/175% draws it evenly.
function PanelSegmented<T extends string>(props: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  ariaLabel: string
}): React.JSX.Element {
  return (
    <RadioGroup.Root
      value={props.value}
      onValueChange={(v) => props.onChange(v as T)}
      orientation="horizontal"
      aria-label={props.ariaLabel}
      className="flex h-8 gap-1 rounded-lg border border-stroke bg-card/50 p-1 backdrop-blur-xl"
    >
      {props.options.map((o) => (
        <RadioGroup.Item
          key={o.value}
          value={o.value}
          className={cn(
            'inline-flex h-full min-w-0 flex-auto cursor-pointer items-center justify-center rounded-md border border-transparent px-2 text-xs font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors duration-200 hover:text-foreground motion-reduce:transition-none',
            'focus-visible:ring-2 focus-visible:ring-ring/60',
            'data-[state=checked]:border-stroke-power-on/50 data-[state=checked]:bg-gradient-to-br data-[state=checked]:from-gradient-start-power-on/15 data-[state=checked]:to-gradient-end-power-on/15 data-[state=checked]:text-foreground data-[state=checked]:shadow-sm'
          )}
        >
          <span className="truncate">{o.label}</span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}

const hintKeys: Record<string, string> = {
  'DOMAIN-SUFFIX': 'hintDomainSuffix',
  DOMAIN: 'hintDomain',
  'DOMAIN-KEYWORD': 'hintKeyword',
  'PROCESS-NAME': 'hintProcess',
  'PROCESS-PATH': 'hintProcess',
  GEOIP: 'hintGeoip',
  GEOSITE: 'hintGeosite'
}

// The form for one own rule: a new one, or the one clicked in the list
const RulePanel: React.FC<Props> = ({ rule, targets, ruleSets, scope, onSubmit, onClose }) => {
  const { t } = useTranslation()
  const formId = useId()
  const valueId = useId()
  const editing = !!rule
  const [value, setValue] = useState<RuleFields>({
    type: rule?.type ?? 'DOMAIN-SUFFIX',
    payload: rule?.payload ?? '',
    proxy: rule?.proxy ?? targets.find((p) => ruleTarget(p) === 'proxy') ?? 'DIRECT',
    params: rule?.params ?? []
  })
  const [place, setPlace] = useState<RulePlace>('start')
  // the group to go back to after «Напрямую» or «Блокировать» was tried
  const [group, setGroup] = useState(
    rule && ruleTarget(rule.proxy) === 'proxy'
      ? rule.proxy
      : targets.find((p) => ruleTarget(p) === 'proxy')
  )
  const kind = ruleTarget(value.proxy)
  const setKind = (next: RouteKind): void => {
    if (next === 'direct') setValue({ ...value, proxy: 'DIRECT' })
    // a rule that drops silently (REJECT-DROP) stays that way
    else if (next === 'reject')
      setValue({
        ...value,
        proxy: rule?.proxy.toUpperCase() === 'REJECT-DROP' ? rule.proxy : 'REJECT'
      })
    else setValue({ ...value, proxy: group ?? '' })
  }
  const [touched, setTouched] = useState(false)
  const [more, setMore] = useState((rule?.params.length ?? 0) > 0)
  const def = ruleDefinition(value.type)
  const check = checkRuleValue(value.type, value.payload)
  const params = [def?.noResolve && 'no-resolve', def?.src && 'src'].filter(Boolean) as string[]

  const label = (type: string): string => {
    const key = typeKeyForPicker(type)
    return key ? t(`pages.rules.types.${key}`) : type
  }

  const hint = ((): string | undefined => {
    if (!check.error && value.type === 'DOMAIN-SUFFIX')
      return t('pages.rules.editor.hintDomainSuffixHost', { host: check.value })
    if (!check.error && value.type === 'DOMAIN')
      return t('pages.rules.editor.hintDomainHost', { host: check.value })
    const key = hintKeys[value.type]
    return key ? t(`pages.rules.editor.${key}`) : undefined
  })()
  const error =
    touched && check.error
      ? check.error === 'empty'
        ? t('pages.rules.editor.emptyValue')
        : t('pages.rules.editor.invalidValue', { example: def?.example ?? '' })
      : undefined

  // what the core would refuse in this rule: the group, or the rule set
  // no group picked yet (the profile has none) is not a missing group
  const problem = value.proxy
    ? ruleProblem([value.type, check.value || value.payload, value.proxy].join(','), scope)
    : undefined
  const targetMissing = problem?.kind === 'target'
  const ruleSetMissing = problem?.kind === 'ruleSet'
  // groups and single servers; a valid target the profile does not list (PASS) stays selectable
  const options = [
    ...new Set([...targets, ...(targetMissing || !value.proxy ? [] : [value.proxy])])
  ].filter((p) => ruleTarget(p) === 'proxy')
  const targetItem = (proxy: string, text: string): React.JSX.Element => (
    <SelectItem key={proxy} value={proxy} className="flag-emoji">
      <RuleTargetLabel kind={ruleTarget(proxy)} label={text} />
    </SelectItem>
  )
  const typeItem = (type: string): React.JSX.Element => (
    <SelectItem key={type} value={type}>
      <span className="flex w-full items-center gap-3">
        <span className="truncate">{label(type)}</span>
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">{type}</span>
      </span>
    </SelectItem>
  )
  const fieldLabel = 'text-xs text-muted-foreground'

  return (
    <aside
      aria-label={editing ? t('pages.rules.editor.rule') : t('pages.rules.editor.newRule')}
      className="flex w-72 shrink-0 flex-col overflow-hidden rounded-xl border border-stroke bg-card/50 shadow-sm backdrop-blur-xl"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-1">
        <h3 className="text-sm font-medium">
          {editing ? t('pages.rules.editor.rule') : t('pages.rules.editor.newRule')}
        </h3>
        <Button
          size="icon-xs"
          variant="ghost"
          className="ml-auto"
          aria-label={t('pages.rules.editor.close')}
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
      <form
        id={formId}
        className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pt-1 pb-3"
        onSubmit={(e) => {
          e.preventDefault()
          setTouched(true)
          if (check.error || !value.proxy) return
          onSubmit(
            {
              ...value,
              payload: check.value,
              params: value.params.filter((p) => params.includes(p))
            },
            editing ? undefined : place
          )
        }}
      >
        <div className="flex flex-col gap-1.5">
          <span className={fieldLabel}>{t('pages.rules.editor.condition')}</span>
          <Select value={value.type} onValueChange={(type) => setValue({ ...value, type })}>
            <SelectTrigger className="w-full" aria-label={t('pages.rules.editor.condition')}>
              <SelectValue>{label(value.type)}</SelectValue>
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {ruleDefinitions.filter((d) => d.common).map((d) => typeItem(d.type))}
              <SelectSeparator />
              <SelectGroup>
                <SelectLabel className="text-xs text-muted-foreground">
                  {t('pages.rules.editor.otherConditions')}
                </SelectLabel>
                {ruleDefinitions.filter((d) => !d.common).map((d) => typeItem(d.type))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={valueId} className={fieldLabel}>
            {t('pages.rules.editor.value')}
          </label>
          {value.type === 'RULE-SET' && ruleSets.length > 0 ? (
            <Select
              value={value.payload}
              onValueChange={(payload) => setValue({ ...value, payload })}
            >
              <SelectTrigger id={valueId} className="w-full font-mono">
                <SelectValue placeholder={t('pages.rules.editor.chooseRuleSet')}>
                  {value.payload || undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ruleSets.map((name) => (
                  <SelectItem key={name} value={name} className="font-mono">
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : value.type === 'PROCESS-NAME' || value.type === 'PROCESS-PATH' ? (
            <ProcessInput
              id={valueId}
              by={value.type === 'PROCESS-PATH' ? 'path' : 'name'}
              value={value.payload}
              placeholder={def?.example}
              invalid={!!error}
              onBlur={() => value.payload && setTouched(true)}
              onChange={(payload) => setValue({ ...value, payload })}
            />
          ) : (
            <Input
              id={valueId}
              autoFocus
              value={value.payload}
              placeholder={def?.example}
              aria-invalid={!!error}
              onBlur={() => value.payload && setTouched(true)}
              onChange={(e) => setValue({ ...value, payload: e.target.value })}
            />
          )}
          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : ruleSetMissing ? (
            <p className="text-xs text-warning">
              {t('pages.rules.editor.ruleSetMissing', { name: problem.name })}
            </p>
          ) : (
            hint && <p className="text-xs text-muted-foreground">{hint}</p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className={fieldLabel}>{t('pages.rules.editor.target')}</span>
          <PanelSegmented<RouteKind>
            ariaLabel={t('pages.rules.editor.target')}
            value={kind}
            onChange={setKind}
            options={[
              { value: 'proxy', label: t('pages.rules.editor.proxy') },
              { value: 'direct', label: t('pages.rules.direct') },
              { value: 'reject', label: t('pages.rules.editor.block') }
            ]}
          />
          {kind === 'proxy' &&
            (options.length > 0 ? (
              <Select
                value={value.proxy || undefined}
                onValueChange={(proxy) => {
                  setValue({ ...value, proxy })
                  setGroup(proxy)
                }}
              >
                <SelectTrigger
                  className={cn('w-full', targetMissing && 'border-warning/60')}
                  aria-label={t('pages.rules.editor.group')}
                >
                  <SelectValue placeholder={t('pages.rules.editor.chooseGroup')}>
                    {targetMissing ? (
                      <span className="flag-emoji flex min-w-0 items-center gap-1.5">
                        <TriangleAlert className="size-4 shrink-0 text-warning" />
                        <span className="truncate line-through decoration-warning/70">
                          {value.proxy}
                        </span>
                      </span>
                    ) : value.proxy ? (
                      <RuleTargetLabel kind="proxy" label={value.proxy} />
                    ) : undefined}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>{options.map((p) => targetItem(p, p))}</SelectContent>
              </Select>
            ) : (
              <p className="text-xs text-muted-foreground">{t('pages.rules.editor.noGroups')}</p>
            ))}
          {targetMissing && (
            <p className="text-xs text-warning">
              {t('pages.rules.editor.groupMissing', { name: problem.name })}
            </p>
          )}
        </div>

        {!editing && (
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>{t('pages.rules.editor.where')}</span>
            <PanelSegmented<RulePlace>
              ariaLabel={t('pages.rules.editor.where')}
              value={place}
              onChange={setPlace}
              options={[
                { value: 'start', label: t('pages.rules.editor.start') },
                { value: 'end', label: t('pages.rules.editor.end') }
              ]}
            />
            {/* «at the end» still means above the catch-all row */}
            {place === 'end' && (
              <span className="text-xs text-muted-foreground">
                {t('pages.rules.editor.whereEndHint')}
              </span>
            )}
          </div>
        )}

        {params.length > 0 && (
          <div>
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore(!more)}
              className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ChevronRight
                className={cn('size-3.5 transition-transform duration-200', more && 'rotate-90')}
              />
              {t('pages.rules.editor.more')}
            </button>
            {more && (
              <div className="mt-2 flex flex-col gap-2.5">
                {params.map((p) => (
                  <label key={p} className="flex cursor-pointer items-start gap-2 text-sm">
                    <Switch
                      size="sm"
                      className="mt-0.5"
                      checked={value.params.includes(p)}
                      onCheckedChange={(on) =>
                        setValue({
                          ...value,
                          params: on ? [...value.params, p] : value.params.filter((x) => x !== p)
                        })
                      }
                    />
                    <span className="flex flex-col">
                      {t(p === 'src' ? 'pages.rules.editor.src' : 'pages.rules.editor.noResolve')}
                      <span className="text-xs text-muted-foreground">
                        {t(
                          p === 'src'
                            ? 'pages.rules.editor.srcHint'
                            : 'pages.rules.editor.noResolveHint'
                        )}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </form>
      <div className="flex justify-end border-t border-border/60 px-3 py-2.5">
        <Button type="submit" form={formId} size="sm" variant="secondary">
          {editing ? t('pages.rules.editor.done') : t('pages.rules.editor.add')}
        </Button>
      </div>
    </aside>
  )
}

export default RulePanel
