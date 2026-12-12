import React, { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'motion/react'
import {
  Cpu,
  Info,
  Keyboard,
  LucideIcon,
  Network,
  Palette,
  Plug,
  SlidersHorizontal,
  Wrench
} from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import BasePage from '@renderer/components/base/base-page'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { useHighlightedRow } from '@renderer/components/settings/ui'
import ConnectionSection from '@renderer/components/settings/sections/connection'
import GeneralSection from '@renderer/components/settings/sections/general'
import InterfaceSection from '@renderer/components/settings/sections/interface'
import ShortcutsSection from '@renderer/components/settings/sections/shortcuts'
import CoreSection from '@renderer/components/settings/sections/core'
import PortsSection from '@renderer/components/settings/sections/ports'
import AdvancedSection from '@renderer/components/settings/sections/advanced'
import AboutSection from '@renderer/components/settings/sections/about'

interface SectionDef {
  id: string
  icon: LucideIcon
  Component: React.FC
  // "expert" sections sit in their own group, "footer" is pinned to the bottom of the list
  group: 'main' | 'expert' | 'footer'
}

const sections: SectionDef[] = [
  { id: 'connection', icon: Plug, Component: ConnectionSection, group: 'main' },
  { id: 'general', icon: SlidersHorizontal, Component: GeneralSection, group: 'main' },
  { id: 'interface', icon: Palette, Component: InterfaceSection, group: 'main' },
  { id: 'shortcuts', icon: Keyboard, Component: ShortcutsSection, group: 'main' },
  { id: 'core', icon: Cpu, Component: CoreSection, group: 'expert' },
  { id: 'ports', icon: Network, Component: PortsSection, group: 'expert' },
  { id: 'advanced', icon: Wrench, Component: AdvancedSection, group: 'expert' },
  { id: 'about', icon: Info, Component: AboutSection, group: 'footer' }
]

function NavItem(props: {
  section: SectionDef
  active: boolean
  compact: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { section, active, compact } = props
  const label = t(`settings.nav.${section.id}`)
  const Icon = section.icon
  const button = (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      aria-label={compact ? label : undefined}
      onClick={() => navigate(`/settings/${section.id}`, { replace: true })}
      className={cn(
        'flex h-8 w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 text-sm text-muted-foreground outline-none transition-colors duration-150 hover:bg-accent/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60',
        active &&
          'border-stroke-power-on/50 bg-gradient-to-br from-gradient-start-power-on/15 to-gradient-end-power-on/15 font-medium text-foreground shadow-sm hover:bg-transparent',
        compact && 'justify-center px-0'
      )}
    >
      <Icon className="size-4 shrink-0" />
      {!compact && <span className="truncate">{label}</span>}
    </button>
  )
  if (!compact) return button
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

const Settings: React.FC = () => {
  const { t } = useTranslation()
  const { section: sectionId } = useParams()
  const highlighted = useHighlightedRow()
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  const current = sections.find((s) => s.id === sectionId)

  // the list folds into icons when the page gets narrow, e.g. with the app sidebar open
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 640))
    observer.observe(el)
    return (): void => observer.disconnect()
  }, [])

  // Clearing a temporary highlight must not scroll the section back to the top.
  const resetSectionScroll = useEffectEvent(() => {
    if (!highlighted) scrollRef.current?.scrollTo({ top: 0 })
  })
  useEffect(() => {
    resetSectionScroll()
  }, [sectionId])

  if (!current) return <Navigate to="/settings/connection" replace />

  const navItems = (group: SectionDef['group']): React.ReactNode =>
    sections
      .filter((s) => s.group === group)
      .map((s) => <NavItem key={s.id} section={s} active={s.id === current.id} compact={compact} />)

  return (
    <BasePage title={t('settings.title')} contentClassName="overflow-hidden">
      <div ref={rootRef} className="flex h-full w-full">
        <nav
          aria-label={t('settings.nav.label')}
          className={cn(
            'flex shrink-0 flex-col gap-0.5 overflow-y-auto pb-2 pl-2 custom-scrollbar',
            compact ? 'w-12' : 'w-48'
          )}
        >
          {navItems('main')}
          {compact ? (
            <div aria-hidden className="mx-auto my-3 h-px w-5 shrink-0 bg-muted-foreground/30" />
          ) : (
            <div className="mt-4 mb-1 shrink-0 px-2.5 text-xs font-medium text-muted-foreground">
              {t('settings.nav.expert')}
            </div>
          )}
          {navItems('expert')}
          <div className="mt-auto pt-3">{navItems('footer')}</div>
        </nav>
        <div ref={scrollRef} className="min-w-0 flex-1 overflow-y-auto custom-scrollbar">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className="mx-auto max-w-[680px] px-5 pt-1"
            >
              <current.Component />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </BasePage>
  )
}

export default Settings
