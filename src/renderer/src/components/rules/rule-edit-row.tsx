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

// drag handle · rule · where it goes · one action; the closing row uses the same columns
export const editRowGrid = 'grid grid-cols-[1rem_minmax(0,1fr)_auto_1.75rem] items-center gap-x-3'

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
      className={cn(
        editRowGrid,
        'group relative h-12 px-3',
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
            className="cursor-grab touch-none rounded text-muted-foreground/50 outline-none hover:text-muted-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 active:cursor-grabbing"
            onClick={(e) => e.stopPropagation()}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" />
          </button>
        )}
      </span>
      <span className={cn('flex min-w-0 flex-col', props.off && 'opacity-50')}>
        <span className={cn('truncate text-sm', props.off && 'line-through')} title={props.raw}>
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
          <span className="truncate text-xs text-muted-foreground">{props.condition}</span>
        )}
      </span>
      <span className={cn('min-w-0', props.off && 'opacity-50')}>
        {props.problem?.kind === 'target' ? (
          <span className="flag-emoji flex max-w-44 items-center gap-1.5 text-sm text-muted-foreground">
            <TriangleAlert className="size-4 shrink-0 text-warning" />
            <span className="truncate line-through decoration-warning/70">{props.target}</span>
          </span>
        ) : (
          <RuleTargetLabel kind={props.kind} label={props.target} />
        )}
      </span>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={props.action.label}
        title={props.action.label}
        className={cn(
          'text-muted-foreground',
          props.action.danger ? 'hover:text-destructive' : 'hover:text-foreground',
          !props.action.always && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
        )}
        onClick={(e) => {
          e.stopPropagation()
          props.action.onClick()
        }}
      >
        {props.action.icon}
      </Button>
    </div>
  )
}

export default RuleEditRow
