import React, { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, CircleAlert, ClipboardPaste } from 'lucide-react'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea
} from '@renderer/components/ui/input-group'
import { Input } from '@renderer/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { Group, SwitchRow } from '@renderer/components/settings/ui'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { cn } from '@renderer/lib/utils'
import { version } from '@renderer/utils/init'

// Pieces shared by the dialogs that add a profile and change one

export function FieldLabel(props: { htmlFor?: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <label htmlFor={props.htmlFor} className="px-1 text-[13px] font-medium text-muted-foreground">
      {props.children}
    </label>
  )
}

export function FieldError({ children }: { children?: string | null }): React.JSX.Element | null {
  if (!children) return null
  return (
    <p role="alert" className="flex items-start gap-1.5 px-1 text-xs leading-4 text-destructive">
      <CircleAlert className="mt-px size-3.5 shrink-0" />
      <span className="select-text">{children}</span>
    </p>
  )
}

export function Disclosure(props: { label: string; children: React.ReactNode }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex cursor-pointer items-center gap-1 self-start rounded-md px-1 py-1 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <ChevronRight
          className={cn('size-4 transition-transform duration-200', open && 'rotate-90')}
        />
        {props.label}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-2">{props.children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// The subscription link: it wraps instead of being cut, so the token can be checked by eye
export function SubscriptionUrlField(props: {
  id: string
  value: string
  onChange: (url: string) => void
  onBlur?: () => void
  // Enter in the field
  onSubmit?: () => void
  invalid?: boolean
  disabled?: boolean
  autoFocus?: boolean
  // marks the field and the paste button for the onboarding tour
  guide?: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  const paste = async (): Promise<void> => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) props.onChange(text.replace(/\s+/g, ''))
    } catch {
      // clipboard access denied
    }
    props.onBlur?.()
  }
  return (
    <InputGroup className="min-h-9 items-start">
      <InputGroupTextarea
        id={props.id}
        data-guide={props.guide ? 'profile-import-url-input' : undefined}
        rows={1}
        spellCheck={false}
        placeholder="https://…"
        autoFocus={props.autoFocus}
        disabled={props.disabled}
        aria-invalid={props.invalid}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value.replace(/\s+/g, ''))}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          props.onSubmit?.()
        }}
        onBlur={props.onBlur}
        className="max-h-24 min-h-0 py-2 font-mono text-[12.5px] leading-5 break-all md:text-[12.5px]"
      />
      <InputGroupAddon align="inline-end" className="self-start py-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <InputGroupButton
              data-guide={props.guide ? 'profile-import-paste-btn' : undefined}
              size="icon-xs"
              disabled={props.disabled}
              aria-label={t('profile.pasteFromClipboard')}
              onClick={paste}
            >
              <ClipboardPaste />
            </InputGroupButton>
          </TooltipTrigger>
          <TooltipContent>{t('profile.pasteFromClipboard')}</TooltipContent>
        </Tooltip>
      </InputGroupAddon>
    </InputGroup>
  )
}

// What changes how the subscription is downloaded: through the proxy, and the User-Agent
export function DownloadOptions(props: {
  useProxy: boolean
  onUseProxyChange: (v: boolean) => void
  ua: string
  onUaChange: (ua: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const { appConfig } = useAppConfig()
  return (
    <>
      <Group>
        <SwitchRow
          id="profile-use-proxy"
          label={t('profile.useProxyUpdate')}
          description={t('profile.useProxyUpdateHint')}
          checked={props.useProxy}
          onChange={props.onUseProxyChange}
        />
      </Group>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="profile-ua">{t('profile.customUA')}</FieldLabel>
        <Input
          id="profile-ua"
          spellCheck={false}
          className="h-9 font-mono text-[12.5px] md:text-[12.5px]"
          placeholder={appConfig?.userAgent || `koala-clash/${version}`}
          value={props.ua}
          onChange={(e) => props.onUaChange(e.target.value)}
        />
      </div>
    </>
  )
}
