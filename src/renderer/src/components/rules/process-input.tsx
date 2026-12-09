import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import { Input } from '@renderer/components/ui/input'
import { Popover, PopoverAnchor, PopoverContent } from '@renderer/components/ui/popover'
import { useConnectionsStore, useConnectionsStream } from '@renderer/store/connections-store'
import { useIconsStore, useProcessAppName, useProcessIcon } from '@renderer/store/icons-store'
import { platform } from '@renderer/utils/init'

// PROCESS-NAME takes the program's file name, PROCESS-PATH its full path
export type ProcessMatch = 'name' | 'path'

interface SeenProcess {
  // what goes into the rule
  value: string
  name: string
  path: string
}

// Programs whose connections the core has seen, named the way the core matches them. Streams
// connections while mounted, so a program that connects now shows up at once.
const useSeenProcesses = (by: ProcessMatch): SeenProcess[] => {
  useConnectionsStream()
  const active = useConnectionsStore((s) => s.active)
  const closed = useConnectionsStore((s) => s.closed)

  return useMemo(() => {
    const seen = new Map<string, SeenProcess>()
    for (const conn of [...active, ...closed]) {
      const { type, process: name, processPath: path } = conn.metadata
      // the core's own requests, and devices from the local network, which have no process
      if (type === 'Inner' || !name) continue
      const value = by === 'name' ? name : path
      if (value && !seen.has(value)) seen.set(value, { value, name, path: path || '' })
    }
    return [...seen.values()]
  }, [active, closed, by])
}

// only macOS has display names apart from the file name
const hasAppNames = platform === 'darwin'

const ProcessOption: React.FC<{
  id: string
  process: SeenProcess
  active: boolean
  onPick: () => void
  onHover: () => void
}> = ({ id, process, active, onPick, onHover }) => {
  const icon = useProcessIcon(process.path, !!process.path)
  const appName = useProcessAppName(process.path, hasAppNames && !!process.path)
  const label = appName || process.name

  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      data-active={active || undefined}
      title={process.value}
      // the focus stays in the field
      onMouseDown={(e) => e.preventDefault()}
      onPointerMove={onHover}
      onClick={onPick}
      className="flex cursor-default items-center gap-2 rounded-xl px-2.5 py-2 text-sm select-none data-[active]:bg-accent/50"
    >
      {icon ? (
        <img src={icon} alt="" className="size-5 shrink-0" />
      ) : (
        <span className="size-5 shrink-0 rounded-md bg-muted" aria-hidden />
      )}
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{label}</span>
        {process.value !== label && (
          <span className="truncate text-xs text-muted-foreground">{process.value}</span>
        )}
      </span>
    </div>
  )
}

interface Props {
  id: string
  by: ProcessMatch
  value: string
  placeholder?: string
  invalid?: boolean
  onChange: (value: string) => void
  onBlur: () => void
}

// The rule's value field, with the programs seen in connections to pick from. Anything else can
// still be typed: a program that has not connected yet is not in the list.
const ProcessInput: React.FC<Props> = (props) => {
  const { t } = useTranslation()
  const listId = useId()
  const processes = useSeenProcesses(props.by)
  const appNames = useIconsStore((s) => s.appNames)
  const anchorRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  // typed since the list opened; until then the list shows every program
  const [query, setQuery] = useState<string>()
  // the highlighted program's value; none until the arrows or the pointer pick one
  const [active, setActive] = useState<string>()

  // by the name shown, not by activity: the list must not reorder under the pointer every tick
  const sorted = useMemo(() => {
    const label = (p: SeenProcess): string => (hasAppNames && appNames[p.path]) || p.name
    return [...processes].sort(
      (a, b) =>
        label(a).localeCompare(label(b), undefined, { sensitivity: 'base' }) ||
        a.value.localeCompare(b.value)
    )
  }, [processes, appNames])
  const shown = useMemo(() => {
    const q = query?.trim().toLowerCase()
    if (!q) return sorted
    return sorted.filter((p) =>
      [p.value, p.name, appNames[p.path]].some((s) => s?.toLowerCase().includes(q))
    )
  }, [sorted, appNames, query])
  const visible = open && shown.length > 0
  const activeIndex = shown.findIndex((p) => p.value === active)
  const optionId = (index: number): string => `${listId}-${index}`

  useEffect(() => {
    if (visible && activeIndex >= 0) {
      document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [visible, activeIndex, listId])

  const show = (highlight?: string): void => {
    setOpen(true)
    setQuery(undefined)
    setActive(highlight)
  }
  const pick = (value: string): void => {
    props.onChange(value)
    setOpen(false)
    setActive(undefined)
  }
  const move = (step: 1 | -1): void => {
    if (!visible) {
      show(step === 1 ? sorted[0]?.value : sorted[sorted.length - 1]?.value)
      return
    }
    const next =
      activeIndex < 0
        ? step === 1
          ? 0
          : shown.length - 1
        : (activeIndex + step + shown.length) % shown.length
    setActive(shown[next].value)
  }

  return (
    <Popover open={visible} onOpenChange={(next) => !next && setOpen(false)}>
      <PopoverAnchor asChild>
        <div ref={anchorRef} className="relative">
          <Input
            ref={inputRef}
            id={props.id}
            autoFocus
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={visible}
            aria-controls={visible ? listId : undefined}
            aria-activedescendant={visible && activeIndex >= 0 ? optionId(activeIndex) : undefined}
            autoComplete="off"
            spellCheck={false}
            value={props.value}
            placeholder={props.placeholder}
            aria-invalid={props.invalid}
            className={cn(processes.length > 0 && 'pr-8')}
            onBlur={props.onBlur}
            onClick={() => !visible && show()}
            onChange={(e) => {
              props.onChange(e.target.value)
              setOpen(true)
              setQuery(e.target.value)
              setActive(undefined)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                move(e.key === 'ArrowDown' ? 1 : -1)
              } else if (e.key === 'Enter') {
                // with nothing highlighted, Enter submits what was typed
                if (visible && activeIndex >= 0) {
                  e.preventDefault()
                  pick(shown[activeIndex].value)
                } else setOpen(false)
              } else if (e.key === 'Escape' && visible) {
                // closes the list, not the panel
                e.preventDefault()
                e.stopPropagation()
                setOpen(false)
              }
            }}
          />
          {processes.length > 0 && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={t('pages.rules.editor.showApps')}
              className="absolute inset-y-0 right-0 flex w-8 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                inputRef.current?.focus()
                if (visible) setOpen(false)
                else show()
              }}
            >
              <ChevronDown className="size-4" />
            </button>
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        collisionPadding={8}
        // the field keeps the focus and handles Escape itself, so the panel stays open
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          if (anchorRef.current?.contains(e.target as Node)) e.preventDefault()
        }}
        className="custom-scrollbar max-h-[min(16rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) overflow-y-auto p-1.5"
      >
        <div id={listId} role="listbox" aria-label={t('pages.rules.editor.apps')}>
          {shown.map((p, i) => (
            <ProcessOption
              key={p.value}
              id={optionId(i)}
              process={p}
              active={i === activeIndex}
              onPick={() => pick(p.value)}
              onHover={() => p.value !== active && setActive(p.value)}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export default ProcessInput
