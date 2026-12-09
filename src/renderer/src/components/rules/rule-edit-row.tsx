import React from 'react'
import { useTranslation } from 'react-i18next'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, TriangleAlert } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import { Button } from '@renderer/components/ui/button'
import type { RuleTarget } from '@renderer/utils/rule-text'
import type { RuleProblem } from '../../../../shared/rule-check'
import { RuleTargetLabel } from './rule-item'

// drag handle · rule · where it goes (fixed, so the labels end on one line) · one action;
// the closing row uses the same columns
export const editRowGrid = 'grid grid-cols-[1rem_minmax(0,1fr)_9rem_2rem] items-center gap-x-3'

export interface RowAction {
  label: string
  icon: React.ReactNode
  onClick: () => void
  danger?: boolean
  // shown all the time, not only on hover
  always?: boolean
}

interface Props {
  // why the core is running without this rule; shown in place of its condition
  problem?: RuleProblem
  id: string
  value: string
  condition: string
  raw: string
  kind: RuleTarget
  target: string
  own: boolean
  off?: boolean
  selected?: boolean
  draggable: boolean
  first: boolean
  onClick?: () => void
  action: RowAction
}

const RuleEditRow: React.FC<Props> = (props) => {
  const { t } = useTranslation()
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: props.id, disabled: !props.own || !props.draggable })

  return (
    <div
      ref={setNodeRef}
      data-rule-key={props.id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onClick={props.onClick}
      // an own rule opens for editing from the keyboard too
      role={props.onClick ? 'button' : undefined}
      tabIndex={props.onClick ? 0 : undefined}
      aria-pressed={props.onClick ? !!props.selected : undefined}
      onKeyDown={(e) => {
        if (!props.onClick || e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          props.onClick()
        }
      }}
      className={cn(
        editRowGrid,
        'group relative h-11 px-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset',
        !props.first && 'border-t border-border/60',
        props.own && 'cursor-pointer hover:bg-accent/30',
        props.selected && 'bg-accent/60 hover:bg-accent/60',
        isDragging && 'z-10 rounded-lg border-transparent bg-card shadow-lg ring-1 ring-stroke'
      )}
    >
      {props.own && (
        <span
          className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-success dark:bg-stroke-power-on"
          aria-hidden
        />
      )}
      <span className="flex justify-center">
        {props.own && props.draggable && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            aria-label={t('pages.rules.editor.drag')}
            className="cursor-grab touch-none rounded text-muted-foreground/70 outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 active:cursor-grabbing"
            onClick={(e) => e.stopPropagation()}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" />
          </button>
        )}
      </span>
      <span className="flex min-w-0 flex-col">
        <span
          className={cn(
            'truncate text-sm',
            props.off && 'text-muted-foreground line-through decoration-muted-foreground/60'
          )}
          title={props.raw}
        >
          {props.value}
        </span>
        {props.problem ? (
          <span className="flex min-w-0 items-center gap-1 text-xs text-warning">
            <TriangleAlert className="size-3 shrink-0" />
            <span className="truncate">
              {props.problem.kind === 'target'
                ? t('pages.rules.editor.noGroup', { name: props.problem.name })
                : t('pages.rules.editor.noRuleSet', { name: props.problem.name })}
            </span>
          </span>
        ) : (
          <span className={cn('truncate text-xs text-muted-foreground', props.off && 'opacity-60')}>
            {props.off ? t('pages.rules.editor.disabled') : props.condition}
          </span>
        )}
      </span>
      {props.problem?.kind === 'target' ? (
        <span className="flag-emoji flex min-w-0 items-center justify-end gap-1.5 text-sm text-muted-foreground">
          <span className="flex w-5 shrink-0 justify-center">
            <TriangleAlert className="size-4 text-warning" />
          </span>
          <span className="truncate line-through decoration-warning/70" title={props.target}>
            {props.target}
          </span>
        </span>
      ) : (
        <RuleTargetLabel
          end
          kind={props.kind}
          label={props.target}
          className={cn(props.off && 'opacity-40')}
        />
      )}
      <span className="flex justify-end">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={props.action.label}
          title={props.action.label}
          className={cn(
            'size-7',
            props.action.danger ? 'hover:text-destructive' : 'hover:text-foreground',
            props.action.always
              ? 'text-foreground'
              : 'text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
          )}
          onClick={(e) => {
            e.stopPropagation()
            props.action.onClick()
          }}
        >
          {props.action.icon}
        </Button>
      </span>
    </div>
  )
}

export default RuleEditRow
