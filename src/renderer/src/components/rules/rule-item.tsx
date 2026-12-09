import React from 'react'
import { ArrowRight, Ban, Shield } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import type { RuleTarget } from '@renderer/utils/rule-text'
import type { RuleText } from './use-rule-text'

// The rule columns shared by the list, the editor and their «everything else» row: the rule,
// then where it goes. The target column has a fixed width so the labels end on one line.
export const ruleColumns = 'grid-cols-[minmax(0,1fr)_9rem]'

// A group name that starts with an emoji («🚀 VPN», «🇳🇱 Амстердам») gives the emoji to the
// mark column and the rest to the name
const leadingEmoji = (name: string): { emoji: string; rest: string } | undefined => {
  const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name)
  const first = graphemes[Symbol.iterator]().next().value?.segment
  if (!first || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first)) return undefined
  const rest = name.slice(first.length).trim()
  return rest ? { emoji: first, rest } : undefined
}

const TargetMark: React.FC<{ kind: RuleTarget; emoji?: string }> = ({ kind, emoji }) => {
  if (kind === 'direct') return <ArrowRight className="size-4 text-muted-foreground" />
  if (kind === 'reject') return <Ban className="size-4 text-destructive" />
  if (emoji) return <span className="text-[15px] leading-none">{emoji}</span>
  return <Shield className="size-4 text-muted-foreground" />
}

// Where the rule sends traffic, as a mark and a word, so it does not rely on colour alone.
// The mark has a column of its own: an arrow for direct, a red sign for blocking, the group's
// own emoji or a plain shield, so every mark and every name sits on one line.
export const RuleTargetLabel: React.FC<{
  kind: RuleTarget
  label: string
  // in a list column the label ends at the column's right edge; in a select it starts left
  end?: boolean
  className?: string
}> = ({ kind, label, end, className }) => {
  const emoji = kind === 'proxy' ? leadingEmoji(label) : undefined
  return (
    <span
      className={cn(
        'flag-emoji flex min-w-0 items-center gap-1.5 text-sm',
        end && 'justify-end',
        kind === 'direct' && 'text-muted-foreground',
        className
      )}
    >
      <span className="flex w-5 shrink-0 items-center justify-center">
        <TargetMark kind={kind} emoji={emoji?.emoji} />
      </span>
      <span className="truncate" title={label}>
        {emoji?.rest ?? label}
      </span>
    </span>
  )
}

interface Props {
  rule: ControllerRulesDetail
  text: RuleText
  first: boolean
}

const RuleItem: React.FC<Props> = ({ rule, text, first }) => (
  <div
    className={cn(
      'grid h-11 items-center gap-x-3 px-3',
      ruleColumns,
      !first && 'border-t border-border/60'
    )}
  >
    <div className="flex min-w-0 flex-col">
      <span className="truncate text-sm" title={rule.payload}>
        {text.value}
      </span>
      <span className="truncate text-xs text-muted-foreground" title={rule.type}>
        {text.condition}
      </span>
    </div>
    <RuleTargetLabel end kind={text.kind} label={text.target} />
  </div>
)

export default RuleItem
