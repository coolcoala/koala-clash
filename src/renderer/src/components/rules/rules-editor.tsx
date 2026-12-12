import React, { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { RadioGroup } from 'radix-ui'
import {
  Code,
  Info,
  List,
  Plus,
  PowerOff,
  Search,
  Trash2,
  TriangleAlert,
  Undo2,
  X
} from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import BasePage from '@renderer/components/base/base-page'
import ConfirmModal from '@renderer/components/base/base-confirm'
import { BaseEditor } from '@renderer/components/base/base-editor-lazy'
import ConnectionsEmpty from '@renderer/components/connections/connections-empty'
import { Button } from '@renderer/components/ui/button'
import { Spinner } from '@renderer/components/ui/spinner'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@renderer/components/ui/input-group'
import { useProfileConfig } from '@renderer/hooks/use-profile-config'
import { isDraftDirty, useRulesDraftStore } from '@renderer/store/rules-draft-store'
import { mihomoHotReloadConfig, setRuleStr } from '@renderer/utils/ipc'
import { includesIgnoreCase } from '@renderer/utils/includes'
import {
  buildDraftData,
  newRuleId,
  OrderedRule,
  orderRules,
  OwnRule,
  parseOverrides,
  pinBeforeMatch,
  repin,
  RuleFields,
  serializeOverrides,
  formatRuleLine
} from '@renderer/utils/rule-overrides'
import { RuleProblem, ruleProblem } from '../../../../shared/rule-check'
import { RuleTargetLabel } from './rule-item'
import RuleEditRow, { editRowGrid } from './rule-edit-row'
import RulePanel from './rule-panel'
import { useRuleText } from './use-rule-text'
import { useScrollbarWidth } from './use-scrollbar-width'

const keyOf = (item: OrderedRule): string => (item.own ? item.rule.id : `p:${item.rule.index}`)

// «Все / Мои» on one track, the selected one on a neutral card like the mode switchers. The track
// keeps the toolbar's 32px: its edge is an inset ring rather than a border, so the 24px items fit
// with the same 4px all round (whole device pixels at 125%/175% on Windows), and the item radius is
// the track's minus that inset
const ScopeSwitch: React.FC<{
  own: boolean
  onChange: (own: boolean) => void
  total: number
  ownCount: number
}> = ({ own, onChange, total, ownCount }) => {
  const { t } = useTranslation()
  const item = (value: 'all' | 'own', label: string, count: number): React.JSX.Element => (
    <RadioGroup.Item
      value={value}
      className={cn(
        'inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-sm border border-transparent px-2 text-xs font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors',
        'hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60',
        'data-[state=checked]:border-stroke data-[state=checked]:bg-card data-[state=checked]:text-foreground data-[state=checked]:shadow-sm'
      )}
    >
      {label}
      <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
    </RadioGroup.Item>
  )
  return (
    <RadioGroup.Root
      value={own ? 'own' : 'all'}
      onValueChange={(v) => onChange(v === 'own')}
      orientation="horizontal"
      aria-label={t('pages.rules.editor.scope')}
      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-foreground/5 p-1 inset-ring inset-ring-stroke"
    >
      {item('all', t('pages.rules.editor.all'), total)}
      {item('own', t('pages.rules.editor.own'), ownCount)}
    </RadioGroup.Root>
  )
}

// The rules page while a profile's rules are edited: the list in the order the core checks it,
// own rules draggable and editable in the side panel, profile rules only switched off.
const RulesEditor: React.FC = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const draft = useRulesDraftStore((s) => s.draft)
  const change = useRulesDraftStore((s) => s.change)
  const setYaml = useRulesDraftStore((s) => s.setYaml)
  const close = useRulesDraftStore((s) => s.close)
  const setOnlyBroken = useRulesDraftStore((s) => s.setOnlyBroken)
  const { profileConfig } = useProfileConfig()
  const ruleText = useRuleText()
  const [query, setQuery] = useState('')
  const [onlyOwn, setOnlyOwn] = useState(false)
  const [panel, setPanel] = useState<{ id?: string } | null>(null)
  const [reveal, setReveal] = useState<string | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [saving, setSaving] = useState(false)
  const [scrollerRef, scrollbar] = useScrollbarWidth()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const data = draft?.data
  const profile = data?.profile
  const last = profile?.[profile.length - 1]
  // the profile's closing MATCH stays under the list as «everything else»
  const match = last?.type === 'MATCH' ? last : undefined

  const items = useMemo(() => {
    if (!data) return []
    const describe = (r: RuleFields): ReturnType<typeof ruleText> => {
      const text = ruleText({ type: r.type, payload: r.payload, proxy: r.proxy, size: -1 })
      const params = r.params.map((p) =>
        p === 'no-resolve'
          ? t('pages.rules.editor.paramNoResolve')
          : p === 'src'
            ? t('pages.rules.editor.paramSrc')
            : p
      )
      return {
        ...text,
        condition: [text.condition, ...params].join(t('pages.rules.detailSeparator'))
      }
    }
    return orderRules(data)
      .filter((x) => x.own || x.rule.index !== match?.index)
      .map((item) => ({ key: keyOf(item), item, text: describe(item.rule) }))
  }, [data, match, ruleText, t])

  // own rules the core is refusing: a group or rule set gone from the profile
  const problems = useMemo(() => {
    const map = new Map<string, RuleProblem>()
    if (!data || !draft) return map
    for (const r of data.own) {
      const problem = ruleProblem(formatRuleLine(r), draft.scope)
      if (problem) map.set(r.id, problem)
    }
    return map
  }, [data, draft])
  const onlyBroken = !!draft?.onlyBroken && problems.size > 0

  // the last one fixed: back to the whole list, as the banner with its switch is gone
  useEffect(() => {
    if (draft?.onlyBroken && draft.status === 'ready' && problems.size === 0) setOnlyBroken(false)
  }, [draft?.onlyBroken, draft?.status, problems.size, setOnlyBroken])

  const filtered = query !== '' || onlyOwn || onlyBroken
  const shown = filtered
    ? items.filter(
        ({ item, text }) =>
          (!onlyOwn || item.own) &&
          (!onlyBroken || (item.own && problems.has(item.rule.id))) &&
          [
            item.rule.payload,
            item.rule.type,
            item.rule.proxy,
            text.value,
            text.condition,
            text.target
          ].some((s) => includesIgnoreCase(s, query))
      )
    : items

  // Each added rule has a new ID, so later edits leave the scroll position alone.
  useEffect(() => {
    if (!reveal) return
    document.querySelector(`[data-rule-key="${reveal}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [reveal])

  if (!draft) return null

  const profileName = profileConfig?.items?.find((i) => i.id === draft.profileId)?.name ?? ''
  const isActive = profileConfig?.current === draft.profileId
  const dirty = isDraftDirty(draft)
  const yamlEdited = !!draft.yaml && draft.yaml.text !== draft.yaml.entry
  const count = draft.changes + (yamlEdited ? 1 : 0)

  const leave = (): void => {
    const to = draft.returnTo
    close()
    navigate(to)
  }

  const save = async (): Promise<void> => {
    let text: string
    if (draft.yaml) {
      try {
        parseOverrides(draft.yaml.text)
      } catch {
        toast.error(t('pages.rules.editor.invalidYaml'))
        return
      }
      text = draft.yaml.text
    } else if (draft.data) {
      text = serializeOverrides(draft.data)
    } else return
    setSaving(true)
    try {
      await setRuleStr(draft.profileId, text)
    } catch (e) {
      toast.error(
        `${t('pages.rules.editor.saveError')}: ${e instanceof Error ? e.message : String(e)}`
      )
      setSaving(false)
      return
    }
    leave()
    if (isActive) {
      // a config the core rejects is reported by the core error banner
      mihomoHotReloadConfig().catch(() => {})
    } else {
      toast(t('pages.rules.editor.savedInactive', { name: profileName }))
    }
  }

  const openYaml = (): void => {
    const entry =
      draft.changes === 0 && draft.fileText !== undefined
        ? draft.fileText
        : draft.data
          ? serializeOverrides(draft.data)
          : (draft.fileText ?? '')
    setPanel(null)
    setYaml({ text: entry, entry })
  }

  const closeYaml = (): void => {
    if (!draft.yaml) return
    if (!yamlEdited) {
      setYaml(null)
      return
    }
    try {
      const next = pinBeforeMatch(
        buildDraftData(draft.profileLines, parseOverrides(draft.yaml.text))
      )
      setYaml(null)
      change(next)
    } catch {
      toast.error(t('pages.rules.editor.invalidYaml'))
    }
  }

  const onDragEnd = ({ active, over }: DragEndEvent): void => {
    if (!data || !over || active.id === over.id) return
    const keys = items.map((i) => i.key)
    const moved = arrayMove(items, keys.indexOf(String(active.id)), keys.indexOf(String(over.id)))
    const order = moved.map((i) => i.item)
    if (match) order.push({ own: false, rule: match })
    change({ ...data, own: repin(order) })
  }

  const remove = (rule: OwnRule): void => {
    if (!data) return
    const pos = data.own.findIndex((r) => r.id === rule.id)
    change({ ...data, own: data.own.filter((r) => r.id !== rule.id) })
    if (panel?.id === rule.id) setPanel(null)
    const profileId = draft.profileId
    toast(t('pages.rules.editor.deleted'), {
      action: {
        label: t('pages.rules.editor.undo'),
        onClick: () => {
          const now = useRulesDraftStore.getState().draft
          if (now?.profileId !== profileId || !now.data) return
          const own = [...now.data.own]
          own.splice(Math.min(pos, own.length), 0, rule)
          change({ ...now.data, own })
        }
      }
    })
  }

  const toggle = (index: number): void => {
    if (!data) return
    const off = new Set(data.off)
    if (off.has(index)) off.delete(index)
    else off.add(index)
    change({ ...data, off })
  }

  const submit = (value: RuleFields, place?: 'start' | 'end'): void => {
    if (!data || !profile) return
    if (panel?.id) {
      change({ ...data, own: data.own.map((r) => (r.id === panel.id ? { ...r, ...value } : r)) })
    } else {
      const rule: OwnRule = {
        ...value,
        id: newRuleId(),
        before: place === 'end' ? (match?.index ?? null) : (profile[0]?.index ?? null)
      }
      change({ ...data, own: place === 'end' ? [...data.own, rule] : [rule, ...data.own] })
      setReveal(rule.id)
    }
    setPanel(null)
  }

  const editing = panel?.id ? data?.own.find((r) => r.id === panel.id) : undefined
  const canYaml = draft.yaml ? draft.status === 'ready' : draft.fileText !== undefined

  return (
    <BasePage
      title={
        <>
          {t('pages.rules.title')}
          <span className="ml-1 truncate text-sm text-muted-foreground">{profileName}</span>
        </>
      }
      contentClassName="flex flex-col overflow-hidden"
      header={
        <>
          {dirty && (
            <span className="mr-1 text-xs whitespace-nowrap text-muted-foreground">
              {t('pages.rules.editor.changes', { count })}
            </span>
          )}
          {canYaml && (
            <Button
              size="sm"
              variant="ghost"
              className="app-nodrag"
              onClick={draft.yaml ? closeYaml : openYaml}
            >
              {draft.yaml ? <List /> : <Code />}
              {draft.yaml
                ? t('pages.rules.editor.visualEditor')
                : t('pages.rules.editor.yamlEditor')}
            </Button>
          )}
          {/* nothing to save: one way out; with edits: cancel or save */}
          {dirty ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="app-nodrag"
                onClick={() => setConfirmDiscard(true)}
              >
                {t('common.cancel')}
              </Button>
              <Button size="sm" className="app-nodrag" disabled={saving} onClick={save}>
                {t('common.save')}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" className="app-nodrag" onClick={leave}>
              {t('common.close')}
            </Button>
          )}
        </>
      }
    >
      {confirmDiscard && (
        <ConfirmModal
          title={t('profile.confirmDiscardTitle')}
          description={t('profile.unsavedChanges')}
          confirmText={t('profile.discardChanges')}
          cancelText={t('profile.keepEditing')}
          onChange={setConfirmDiscard}
          onConfirm={leave}
        />
      )}
      {problems.size > 0 && !draft.yaml && (
        <div
          role="status"
          className="mx-2 mb-2 flex shrink-0 items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
        >
          <TriangleAlert className="size-4 shrink-0 text-warning" />
          <span className="min-w-0 flex-1">{t('pages.rules.brokenRules')}</span>
          <Button size="xs" variant="outline" onClick={() => setOnlyBroken(!onlyBroken)}>
            {onlyBroken ? t('pages.rules.editor.showAll') : t('pages.rules.editor.showBroken')}
          </Button>
        </div>
      )}
      {!isActive && draft.status !== 'loading' && (
        <div
          role="status"
          className="mx-2 mb-2 flex shrink-0 items-center gap-2 rounded-lg border border-stroke bg-card/50 px-3 py-2 text-sm backdrop-blur-xl"
        >
          <Info className="size-4 shrink-0 text-muted-foreground" />
          {t('pages.rules.editor.notActive', { name: profileName })}
        </div>
      )}

      {draft.status === 'loading' ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner className="size-8" />
        </div>
      ) : draft.yaml ? (
        <div className="mx-2 mb-2 min-h-0 flex-1 overflow-hidden rounded-xl border border-stroke">
          <BaseEditor
            language="yaml"
            value={draft.yaml.text}
            onChange={(text) => draft.yaml && setYaml({ ...draft.yaml, text })}
          />
        </div>
      ) : draft.status === 'error' || !data ? (
        <ConnectionsEmpty
          icon={TriangleAlert}
          title={t('pages.rules.editor.loadError')}
          description={draft.error}
          action={
            draft.fileText !== undefined
              ? { label: t('pages.rules.editor.yamlEditor'), onClick: openYaml }
              : undefined
          }
        />
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-2 px-2 pb-2">
            <InputGroup className="h-8 max-w-60 flex-1">
              <InputGroupAddon>
                <Search className="size-4 text-muted-foreground" />
              </InputGroupAddon>
              <InputGroupInput
                className="h-8 text-sm"
                value={query}
                placeholder={t('common.filter')}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  variant="ghost"
                  className={query ? '' : 'pointer-events-none opacity-0'}
                  disabled={!query}
                  aria-label={t('pages.rules.clearFilter')}
                  onClick={() => setQuery('')}
                >
                  <X className="text-base" />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <ScopeSwitch
              own={onlyOwn}
              onChange={setOnlyOwn}
              total={items.length + (match ? 1 : 0)}
              ownCount={data.own.length}
            />
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => setPanel({})}>
              <Plus />
              {t('pages.rules.editor.add')}
            </Button>
          </div>
          <div className="mx-2 mb-2 flex min-h-0 flex-1 gap-2">
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-stroke bg-card/50 shadow-sm backdrop-blur-xl">
              <div
                ref={scrollerRef}
                className="custom-scrollbar min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
              >
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={onDragEnd}
                >
                  <SortableContext
                    items={filtered ? [] : shown.map((i) => i.key)}
                    strategy={verticalListSortingStrategy}
                  >
                    {shown.map(({ key, item, text }, i) => (
                      <RuleEditRow
                        key={key}
                        id={key}
                        value={text.value}
                        condition={text.condition}
                        raw={item.own ? item.rule.payload : item.rule.raw}
                        kind={text.kind}
                        target={text.target}
                        own={item.own}
                        first={i === 0}
                        draggable={!filtered}
                        selected={item.own && panel?.id === item.rule.id}
                        problem={item.own ? problems.get(item.rule.id) : undefined}
                        off={!item.own && data.off.has(item.rule.index)}
                        onClick={item.own ? () => setPanel({ id: item.rule.id }) : undefined}
                        action={
                          item.own
                            ? {
                                label: t('pages.rules.editor.delete'),
                                icon: <Trash2 />,
                                danger: true,
                                onClick: () => remove(item.rule)
                              }
                            : data.off.has(item.rule.index)
                              ? {
                                  label: t('pages.rules.editor.enable'),
                                  icon: <Undo2 />,
                                  always: true,
                                  onClick: () => toggle(item.rule.index)
                                }
                              : {
                                  label: t('pages.rules.editor.disable'),
                                  icon: <PowerOff />,
                                  onClick: () => toggle(item.rule.index)
                                }
                        }
                      />
                    ))}
                  </SortableContext>
                </DndContext>
                {shown.length === 0 && (
                  <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                    {onlyOwn && !query
                      ? t('pages.rules.editor.noOwnRules')
                      : t('pages.rules.emptyFilterTitle')}
                  </div>
                )}
              </div>
              {match && !onlyOwn && (
                <div
                  title={t('pages.rules.everythingElseHint')}
                  // the list's scrollbar is beside the rows, not beside this row
                  style={{ paddingRight: `calc(0.75rem + ${scrollbar}px)` }}
                  className={cn(
                    editRowGrid,
                    'h-11 shrink-0 border-t border-stroke bg-card/40 px-3'
                  )}
                >
                  <span />
                  <span className="text-sm font-medium">{t('pages.rules.everythingElse')}</span>
                  <RuleTargetLabel
                    end
                    kind={ruleText({ ...match, size: -1 }).kind}
                    label={ruleText({ ...match, size: -1 }).target}
                  />
                  <span />
                </div>
              )}
            </div>
            {panel && (
              <RulePanel
                key={panel.id ?? 'new'}
                rule={editing}
                targets={draft.targets}
                scope={draft.scope}
                ruleSets={draft.ruleSets}
                onClose={() => setPanel(null)}
                onSubmit={submit}
              />
            )}
          </div>
        </>
      )}
    </BasePage>
  )
}

export default RulesEditor
