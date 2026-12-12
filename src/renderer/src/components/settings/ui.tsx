import * as React from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'motion/react'
import { RadioGroup } from 'radix-ui'
import { create } from 'zustand'
import { CircleAlert, Plus, X } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import { Switch } from '@renderer/components/ui/switch'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText
} from '@renderer/components/ui/input-group'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

/* ---------- cross-links: a link opens a section and briefly highlights a row there ---------- */

const useHighlight = create<{ id: string | null; set: (id: string | null) => void }>((set) => ({
  id: null,
  set: (id) => set({ id })
}))

export function useGoToSetting(): (section: string, rowId?: string) => void {
  const navigate = useNavigate()
  const setHighlight = useHighlight((s) => s.set)
  return (section, rowId) => {
    setHighlight(rowId ?? null)
    navigate(`/settings/${section}`)
  }
}

export const useHighlightedRow = (): string | null => useHighlight((s) => s.id)

/* ---------- layout ---------- */

export function Section(props: { title: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-6 pb-12">
      <h2 className="px-1 text-xl font-semibold tracking-tight">{props.title}</h2>
      {props.children}
    </div>
  )
}

export function Group(props: {
  title?: string
  description?: React.ReactNode
  tone?: 'danger'
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="flex flex-col gap-2">
      {(props.title || props.description) && (
        <div className="px-1">
          {props.title && (
            <h3
              className={cn(
                'text-[13px] font-medium text-muted-foreground',
                props.tone === 'danger' && 'text-destructive'
              )}
            >
              {props.title}
            </h3>
          )}
          {props.description && (
            <p className="text-xs text-muted-foreground">{props.description}</p>
          )}
        </div>
      )}
      <div
        className={cn(
          'divide-y divide-border overflow-hidden rounded-xl border border-stroke bg-card/50 shadow-sm backdrop-blur-xl',
          props.tone === 'danger' && 'border-destructive/40'
        )}
      >
        {props.children}
      </div>
    </section>
  )
}

// true inside a well: rows get the compact look, and deeper dependents stay in the same well
const WellContext = React.createContext(false)

// Lines between rows in a well, also above deeper dependents: the card's divide-border
// shows up brighter on the well's tint
const wellDivider = 'divide-y divide-black/[0.06] dark:divide-white/[0.07]'

/*
 * Dependent settings open in a "well" under their parent row: an inset panel inside the card.
 * Only one level: dependents of a row that is already in a well appear as its siblings there.
 */
export function Nested(props: { open: boolean; children?: React.ReactNode }): React.JSX.Element {
  const inWell = React.use(WellContext)
  const hasChildren = Array.isArray(props.children)
    ? props.children.some(Boolean)
    : !!props.children
  return (
    <AnimatePresence initial={false}>
      {props.open && hasChildren && (
        <motion.div
          key="nested"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
          className="overflow-hidden"
        >
          {inWell ? (
            <div
              className={cn(wellDivider, 'border-t border-black/[0.06] dark:border-white/[0.07]')}
            >
              {props.children}
            </div>
          ) : (
            <div className="px-3 pb-3">
              <WellContext value={true}>
                <div
                  className={cn(
                    wellDivider,
                    'overflow-hidden rounded-lg border border-black/[0.06] bg-black/[0.04] dark:border-white/[0.06] dark:bg-black/25'
                  )}
                >
                  {props.children}
                </div>
              </WellContext>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export interface RowProps {
  id?: string
  label: React.ReactNode
  description?: React.ReactNode
  badges?: React.ReactNode
  control?: React.ReactNode
  htmlFor?: string
  error?: string | null
  nested?: React.ReactNode
  nestedOpen?: boolean
  disabled?: boolean
}

export function Row(props: RowProps): React.JSX.Element {
  const highlighted = useHighlight((s) => !!props.id && s.id === props.id)
  const clearHighlight = useHighlight((s) => s.set)
  const inWell = React.use(WellContext)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!highlighted) return
    ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const timer = setTimeout(() => clearHighlight(null), 1800)
    return (): void => clearTimeout(timer)
  }, [highlighted, clearHighlight])

  return (
    <div ref={ref} className={cn(highlighted && 'settings-row-highlight')}>
      <div
        className={cn(
          'flex items-center gap-4',
          inWell ? 'min-h-11 px-3.5 py-2.5' : 'min-h-13 px-4 py-3',
          props.disabled && 'opacity-50'
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {props.htmlFor ? (
              <label
                htmlFor={props.htmlFor}
                className={cn('cursor-pointer text-sm leading-5', !inWell && 'font-medium')}
              >
                {props.label}
              </label>
            ) : (
              <span className={cn('text-sm leading-5', !inWell && 'font-medium')}>
                {props.label}
              </span>
            )}
            {props.badges}
          </div>
          {props.description && (
            <div className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground text-pretty">
              {props.description}
            </div>
          )}
        </div>
        {props.control && <div className="flex shrink-0 items-center gap-2">{props.control}</div>}
      </div>
      {props.error && (
        <p
          role="alert"
          className={cn(
            '-mt-1.5 flex items-center gap-1.5 pb-3 text-xs text-destructive',
            inWell ? 'px-3.5' : 'px-4'
          )}
        >
          <CircleAlert className="size-3.5 shrink-0" />
          {props.error}
        </p>
      )}
      <Nested open={!!props.nestedOpen}>{props.nested}</Nested>
    </div>
  )
}

export function SwitchRow(
  props: Omit<RowProps, 'control' | 'htmlFor' | 'nested' | 'nestedOpen'> & {
    checked: boolean
    onChange: (v: boolean) => void
    switchDisabled?: boolean
    children?: React.ReactNode
  }
): React.JSX.Element {
  const autoId = useId()
  const { checked, onChange, switchDisabled, children, ...rest } = props
  const switchId = `sw-${rest.id ?? autoId}`
  return (
    <Row
      {...rest}
      htmlFor={switchId}
      control={
        <Switch
          id={switchId}
          checked={checked}
          disabled={switchDisabled}
          onCheckedChange={onChange}
        />
      }
      nested={children}
      nestedOpen={checked}
    />
  )
}

// A card for something that is switched on as a whole (TUN, system proxy): the title row
// turns it on, the rows below are its own settings
export function ToggleCard(props: {
  id: string
  title: string
  description?: string
  checked: boolean
  onChange: (v: boolean) => void
  switchDisabled?: boolean
  children?: React.ReactNode
}): React.JSX.Element {
  const switchId = `sw-${props.id}`
  return (
    <section
      aria-labelledby={`${props.id}-title`}
      className="divide-y divide-border overflow-hidden rounded-xl border border-stroke bg-card/50 shadow-sm backdrop-blur-xl"
    >
      <div className="flex items-center gap-4 px-4 py-4">
        <div className="min-w-0 flex-1">
          <label
            id={`${props.id}-title`}
            htmlFor={switchId}
            className="cursor-pointer text-base leading-6 font-semibold"
          >
            {props.title}
          </label>
          {props.description && (
            <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground text-pretty">
              {props.description}
            </p>
          )}
        </div>
        <Switch
          id={switchId}
          checked={props.checked}
          disabled={props.switchDisabled}
          onCheckedChange={props.onChange}
        />
      </div>
      {props.children}
    </section>
  )
}

export function Notice(props: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 bg-warning/10 px-4 py-3 text-[13px] leading-[18px]"
    >
      <CircleAlert className="mt-px size-4 shrink-0 text-warning" />
      <span>{props.children}</span>
    </div>
  )
}

/* ---------- controls ---------- */

export interface SegmentOption<T extends string> {
  value: T
  label: React.ReactNode
  disabled?: boolean
  hint?: string
}

// One-of-many choice: radio semantics (arrow keys, aria-checked) in the look of the app's tabs
export function Segmented<T extends string>(props: {
  value: T
  onChange: (v: T) => void
  options: SegmentOption<T>[]
  ariaLabel: string
}): React.JSX.Element {
  return (
    <RadioGroup.Root
      value={props.value}
      onValueChange={(v) => props.onChange(v as T)}
      orientation="horizontal"
      aria-label={props.ariaLabel}
      className="inline-flex h-8 items-center rounded-lg bg-card/50 p-1 inset-ring inset-ring-stroke backdrop-blur-xl"
    >
      {props.options.map((o) => (
        <RadioGroup.Item
          key={o.value}
          value={o.value}
          disabled={o.disabled}
          className={cn(
            'relative inline-flex h-full cursor-pointer items-center justify-center gap-1 rounded-sm border border-transparent px-2.5 text-xs font-medium whitespace-nowrap text-muted-foreground outline-none transition-all duration-200 hover:text-foreground',
            'focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:text-muted-foreground',
            'data-[state=checked]:border-stroke-power-on/50 data-[state=checked]:bg-gradient-to-br data-[state=checked]:from-gradient-start-power-on/15 data-[state=checked]:to-gradient-end-power-on/15 data-[state=checked]:text-foreground data-[state=checked]:shadow-sm'
          )}
        >
          {o.label}
          {o.hint && (
            <span className="rounded bg-muted px-1 text-[10px] leading-4 font-normal">
              {o.hint}
            </span>
          )}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

export interface Draft {
  error: string | null
  inputProps: {
    value: string
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
    onBlur: () => void
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void
    'aria-invalid': boolean
  }
}

// A text field that applies on Enter or when focus leaves it; Esc brings the saved value back
export function useDraft<T>(
  value: T,
  parse: (s: string) => Parsed<T>,
  onCommit: (v: T) => void | Promise<void>,
  format: (v: T) => string = (v) => String(v ?? '')
): Draft {
  const saved = format(value)
  const [previousSaved, setPreviousSaved] = useState(saved)
  const [draft, setDraft] = useState(saved)
  const [error, setError] = useState<string | null>(null)

  // Only a new persisted value should discard an in-progress edit.
  if (previousSaved !== saved) {
    setPreviousSaved(saved)
    setDraft(saved)
    setError(null)
  }

  const commit = (): void => {
    const r = parse(draft)
    if (!r.ok) {
      setError(r.error)
      return
    }
    setError(null)
    if (format(r.value) !== saved) void onCommit(r.value)
  }

  return {
    error,
    inputProps: {
      value: draft,
      onChange: (e) => {
        setDraft(e.target.value)
        if (error) setError(null)
      },
      onBlur: commit,
      onKeyDown: (e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(saved)
          setError(null)
        }
      },
      'aria-invalid': !!error
    }
  }
}

export function useIntParser(): (min: number, max: number) => (s: string) => Parsed<number> {
  const { t } = useTranslation()
  return (min, max) => (s) => {
    const trimmed = s.trim()
    if (!/^\d+$/.test(trimmed)) return { ok: false, error: t('settings.common.integer') }
    const n = Number(trimmed)
    if (n < min || n > max) return { ok: false, error: t('settings.common.range', { min, max }) }
    return { ok: true, value: n }
  }
}

export function NumberInput(props: {
  field: Draft
  unit?: string
  ariaLabel: string
  className?: string
}): React.JSX.Element {
  return (
    <InputGroup className={cn('h-8 w-28', props.className)}>
      <InputGroupInput
        inputMode="numeric"
        aria-label={props.ariaLabel}
        className="tabular-nums"
        {...props.field.inputProps}
      />
      {props.unit && (
        <InputGroupAddon align="inline-end">
          <InputGroupText>{props.unit}</InputGroupText>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}

export function IconAction(props: {
  label: string
  onClick?: () => void
  disabled?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={props.label}
          disabled={props.disabled}
          onClick={props.onClick}
        >
          {props.children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{props.label}</TooltipContent>
    </Tooltip>
  )
}

export function InlineLink(props: {
  section?: string
  rowId?: string
  onClick?: () => void
  // optional: inside <Trans> the text comes from the translation. Name the tag there <goto>,
  // not <link>: a void HTML element gets no children and the text lands outside the button
  children?: React.ReactNode
}): React.JSX.Element {
  const goTo = useGoToSetting()
  return (
    <button
      type="button"
      className="cursor-pointer font-medium text-foreground underline decoration-gradient-end-power-on/70 underline-offset-2 hover:decoration-gradient-end-power-on hover:decoration-2"
      onClick={() => {
        if (props.onClick) props.onClick()
        else if (props.section) goTo(props.section, props.rowId)
      }}
    >
      {props.children}
    </button>
  )
}

/* ---------- badges ---------- */

const badgeBase =
  'inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-[11px] leading-none font-medium whitespace-nowrap'

export function ProfileBadge(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <span
      className={cn(badgeBase, 'border-stroke text-muted-foreground')}
      title={t('settings.common.fromProfileHint')}
    >
      {t('settings.common.fromProfile')}
    </span>
  )
}

export function StatusBadge(props: {
  tone: 'success' | 'muted' | 'warning'
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <span
      className={cn(
        badgeBase,
        'gap-1.5',
        props.tone === 'success' && 'border-success/40 bg-success/10 text-success',
        props.tone === 'muted' && 'border-stroke text-muted-foreground',
        props.tone === 'warning' && 'border-warning/40 bg-warning/10 text-warning'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 rounded-full',
          props.tone === 'success' && 'bg-success',
          props.tone === 'muted' && 'bg-muted-foreground',
          props.tone === 'warning' && 'bg-warning'
        )}
      />
      {props.children}
    </span>
  )
}

/* ---------- lists: a summary in the row, editing in a dialog ---------- */

export interface ListDialogOptions {
  title: string
  description?: string
  placeholder: string
  // a second field for "user:password" items
  pair?: { placeholder: string }
  // the first entry is required and cannot be removed
  lockFirst?: boolean
  extraActions?: (list: string[], setList: (l: string[]) => void) => React.ReactNode
}

export function ListRow(props: {
  id?: string
  label: React.ReactNode
  description?: React.ReactNode
  items: string[]
  emptyText?: string
  summary?: string
  dialog: ListDialogOptions
  onSave: (items: string[]) => void | Promise<void>
}): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { items } = props
  const text =
    props.summary ??
    (items.length === 0
      ? (props.emptyText ?? t('settings.common.notSet'))
      : items.length <= 2
        ? items.join(t('settings.common.listSeparator'))
        : t('settings.common.andMore', {
            items: items.slice(0, 2).join(t('settings.common.listSeparator')),
            count: items.length - 2
          }))
  return (
    <>
      <Row
        id={props.id}
        label={props.label}
        description={props.description}
        control={
          <>
            <span
              className="max-w-44 truncate text-sm text-muted-foreground"
              title={items.join('\n')}
            >
              {text}
            </span>
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              {t('settings.common.edit')}
            </Button>
          </>
        }
      />
      {open && (
        <ListEditorDialog
          {...props.dialog}
          items={items}
          onSave={props.onSave}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function ListEditorDialog(
  props: ListDialogOptions & {
    items: string[]
    onSave: (items: string[]) => void | Promise<void>
    onClose: () => void
  }
): React.JSX.Element {
  const { t } = useTranslation()
  const [list, setList] = useState(props.items)
  const [draft, setDraft] = useState('')
  const [secondDraft, setSecondDraft] = useState('')

  // a pasted list (one per line or comma separated) adds every entry at once
  const pending = props.pair
    ? draft.trim()
      ? [`${draft.trim()}:${secondDraft}`]
      : []
    : draft
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
  const fresh = pending.filter((v) => !list.includes(v))

  const add = (): void => {
    if (fresh.length === 0) return
    setList([...list, ...fresh])
    setDraft('')
    setSecondDraft('')
  }
  const shown = (item: string): string => (props.pair ? item.split(':')[0] : item)

  return (
    <Dialog open onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{props.title}</DialogTitle>
          {props.description && <DialogDescription>{props.description}</DialogDescription>}
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <ul className="flex max-h-60 flex-col gap-1.5 overflow-y-auto custom-scrollbar">
            {list.length === 0 && (
              <li className="rounded-lg border border-dashed border-stroke py-6 text-center text-sm text-muted-foreground">
                {t('settings.common.listEmpty')}
              </li>
            )}
            {list.map((item, i) => (
              <li
                key={item}
                className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-stroke bg-card/40 pr-1 pl-3 text-sm"
              >
                <span className="flex-1 truncate font-mono text-[13px] select-text">
                  {props.pair ? `${shown(item)}  ·  ••••••` : item}
                </span>
                {!(props.lockFirst && i === 0) && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={t('settings.common.removeItem', { item: shown(item) })}
                    onClick={() => setList(list.filter((_, j) => j !== i))}
                  >
                    <X />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
          >
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={props.placeholder}
              aria-label={props.placeholder}
              className="h-9"
            />
            {props.pair && (
              <Input
                type="password"
                value={secondDraft}
                onChange={(e) => setSecondDraft(e.target.value)}
                placeholder={props.pair.placeholder}
                aria-label={props.pair.placeholder}
                className="h-9"
              />
            )}
            <Button type="submit" variant="outline" className="h-9" disabled={fresh.length === 0}>
              <Plus />
              {t('settings.common.add')}
            </Button>
          </form>
          {props.extraActions && (
            <div className="flex flex-wrap gap-2">{props.extraActions(list, setList)}</div>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{t('common.cancel')}</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button onClick={() => props.onSave(list)}>{t('common.save')}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
