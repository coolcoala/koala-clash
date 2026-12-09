import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { useSidebar } from '@renderer/components/ui/sidebar'
import { useOutboundMode } from '@renderer/hooks/use-outbound-mode'
import { cn } from '@renderer/lib/utils'
import { Globe, Route } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

const SIDEBAR_ANIMATION_MS = 200

const OutboundModeSwitcher: React.FC = () => {
  const { t } = useTranslation()
  const { state, isMobile } = useSidebar()
  const collapsed = state === 'collapsed'
  const { mode, setMode } = useOutboundMode()

  // Sync layout switch with sidebar animation:
  // - Collapsing: switch to icon-only immediately (shrink before sidebar narrows)
  // - Expanding: wait for sidebar to finish widening, then switch
  const [iconOnly, setIconOnly] = useState(collapsed)
  const [fading, setFading] = useState(false)

  useEffect(() => {
    if (collapsed) {
      setFading(true)
      const timer = setTimeout(() => {
        setIconOnly(true)
        setFading(false)
      }, 50)
      return () => clearTimeout(timer)
    } else {
      setFading(true)
      const timer = setTimeout(() => {
        setIconOnly(false)
        setFading(false)
      }, SIDEBAR_ANIMATION_MS)
      return () => clearTimeout(timer)
    }
  }, [collapsed])

  if (!mode) return null

  const modes = [
    { value: 'rule' as const, icon: Route, label: t('sider.ruleMode') },
    { value: 'global' as const, icon: Globe, label: t('common.global') }
  ]

  // Same look as the tray menu's switcher: a neutral thumb slides under the picked mode, so the
  // only green in the window is the connection. Expanded, each tile has the icon above the label:
  // side by side «По правилам» did not fit on one line
  return (
    <div
      role="radiogroup"
      aria-label={t('settings.shortcuts.groups.proxyMode')}
      className={cn(
        // 4px, not 3: whole device pixels at 125% and 175% Windows scaling too, so the thumb
        // sits as far from the top as from the bottom
        'grid rounded-lg border border-stroke bg-foreground/5 p-1 transition-opacity duration-150',
        iconOnly ? 'grid-rows-2' : 'w-full grid-cols-2',
        fading ? 'opacity-0' : 'opacity-100'
      )}
    >
      {/* Shares the first button's grid cell, so it has the very same box. A new one for each
          layout: otherwise it would slide across when the layout turns */}
      <span
        key={iconOnly ? 'column' : 'row'}
        aria-hidden
        className={cn(
          'col-start-1 row-start-1 rounded-md border border-stroke bg-card shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none',
          mode === 'global' && (iconOnly ? 'translate-y-full' : 'translate-x-full')
        )}
      />
      {modes.map(({ value, icon: Icon, label }, i) => (
        <Tooltip key={value}>
          <TooltipTrigger asChild>
            <button
              type="button"
              role="radio"
              aria-checked={mode === value}
              aria-label={iconOnly ? label : undefined}
              onClick={() => setMode(value)}
              className={cn(
                'relative flex min-w-0 cursor-pointer items-center justify-center rounded-md font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                iconOnly
                  ? cn('col-start-1 size-8', i === 0 ? 'row-start-1' : 'row-start-2')
                  : cn(
                      'row-start-1 h-10 flex-col gap-1 px-1 text-xs leading-none',
                      i === 0 ? 'col-start-1' : 'col-start-2'
                    ),
                mode === value ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              {!iconOnly && <span className="max-w-full truncate">{label}</span>}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right" hidden={!iconOnly || isMobile}>
            {label}
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}

export default OutboundModeSwitcher
