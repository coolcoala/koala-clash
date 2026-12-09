import React from 'react'
import { ArrowRight, Ban, ShieldCheck } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import type { RuleTarget } from '@renderer/utils/rule-text'
import type { RuleText } from './use-rule-text'

const targetIcons: Record<RuleTarget, React.ReactNode> = {
  proxy: <ShieldCheck className="size-4 shrink-0 text-success dark:text-stroke-power-on" />,
  direct: <ArrowRight className="size-4 shrink-0 text-muted-foreground" />,
  reject: <Ban className="size-4 shrink-0 text-destructive" />
}

// Where the rule sends traffic: an icon and a word, so it does not rely on color alone
export const RuleTargetLabel: React.FC<{ kind: RuleTarget; label: string }> = ({ kind, label }) => (
  <span
    className={cn(
      'flag-emoji flex max-w-44 shrink-0 items-center gap-1.5 text-sm',
      kind === 'direct' && 'text-muted-foreground'
    )}
  >
    {targetIcons[kind]}
    <span className="truncate" title={label}>
      {label}
    </span>
  </span>
)

interface Props {
  rule: ControllerRulesDetail
  text: RuleText
  first: boolean
}

const RuleItem: React.FC<Props> = ({ rule, text, first }) => (
  <div className={cn('flex h-12 items-center gap-3 px-3', !first && 'border-t border-border/60')}>
    <div className="flex min-w-0 flex-1 flex-col">
      <span className="truncate text-sm" title={rule.payload}>
        {text.value}
      </span>
      <span className="truncate text-xs text-muted-foreground" title={rule.type}>
        {text.condition}
      </span>
    </div>
    <RuleTargetLabel kind={text.kind} label={text.target} />
  </div>
)

export default RuleItem
