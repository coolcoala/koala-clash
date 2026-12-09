import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import { Kbd, KbdGroup } from '@renderer/components/ui/kbd'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { platform } from '@renderer/utils/init'
import { registerShortcut } from '@renderer/utils/ipc'
import { Group, IconAction, Row, Section } from '../ui'

type ShortcutAction =
  | 'showWindowShortcut'
  | 'showFloatingWindowShortcut'
  | 'triggerTunShortcut'
  | 'triggerSysProxyShortcut'
  | 'ruleModeShortcut'
  | 'globalModeShortcut'
  | 'directModeShortcut'
  | 'quitWithoutCoreShortcut'
  | 'restartAppShortcut'

// The verb sits in the group title, so each row is a short noun
const groups: { title: string; items: ShortcutAction[] }[] = [
  { title: 'showOrHide', items: ['showWindowShortcut', 'showFloatingWindowShortcut'] },
  { title: 'toggle', items: ['triggerTunShortcut', 'triggerSysProxyShortcut'] },
  { title: 'proxyMode', items: ['ruleModeShortcut', 'globalModeShortcut', 'directModeShortcut'] },
  { title: 'app', items: ['quitWithoutCoreShortcut', 'restartAppShortcut'] }
]
const allActions = groups.flatMap((g) => g.items)

const keyMap: Record<string, string> = {
  Backquote: '`',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Comma: ',',
  Equal: '=',
  Minus: '-',
  Plus: 'PLUS',
  Period: '.',
  Quote: "'",
  Semicolon: ';',
  Slash: '/',
  CapsLock: 'Capslock',
  ContextMenu: 'Contextmenu',
  Space: 'Space',
  Tab: 'Tab',
  Convert: 'Convert',
  Delete: 'Delete',
  End: 'End',
  Help: 'Help',
  Home: 'Home',
  PageDown: 'Pagedown',
  PageUp: 'Pageup',
  PrintScreen: 'Printscreen',
  ScrollLock: 'Scrolllock',
  Pause: 'Pause',
  Insert: 'Insert',
  Suspend: 'Suspend'
}

const isMac = platform === 'darwin'

// Electron accelerator parts for a key press: the modifiers held and the key, if any
const readKeys = (e: React.KeyboardEvent): { mods: string[]; key: string } => {
  const mods: string[] = []
  if (e.ctrlKey) mods.push('Ctrl')
  if (e.shiftKey) mods.push('Shift')
  if (e.metaKey) mods.push(isMac ? 'Command' : 'Super')
  if (e.altKey) mods.push('Alt')
  let key = ''
  const { code } = e
  if (code.startsWith('Key')) key = code.substring(3)
  else if (code.startsWith('Digit')) key = code.substring(5)
  else if (code.startsWith('Arrow')) key = code.substring(5)
  else if (code.startsWith('Intl')) key = code.substring(4)
  else if (code.startsWith('Numpad')) key = e.key.length === 1 ? 'Num' + code.substring(6) : e.key
  else if (/^F\d+$/.test(code)) key = code
  else if (keyMap[code] !== undefined) key = keyMap[code]
  return { mods, key }
}

const display = (token: string): string => {
  if (isMac) {
    const mac: Record<string, string> = { Command: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧' }
    return mac[token] ?? token
  }
  return token === 'Super' ? 'Win' : token
}

function Keys(props: { accel: string }): React.JSX.Element {
  return (
    <KbdGroup>
      {props.accel
        .split('+')
        .filter(Boolean)
        .map((token, i) => (
          <Kbd key={`${token}-${i}`} className="h-5 min-w-5 bg-foreground/10 text-foreground">
            {display(token)}
          </Kbd>
        ))}
    </KbdGroup>
  )
}

function ShortcutRow(props: { action: ShortcutAction }): React.JSX.Element {
  const { t } = useTranslation()
  const { appConfig, patchAppConfig } = useAppConfig()
  const value = (appConfig?.[props.action] as string | undefined) ?? ''
  const [recording, setRecording] = useState(false)
  const [live, setLive] = useState('')
  const [error, setError] = useState<string | null>(null)
  const label = t(`settings.shortcuts.${props.action}`)
  const fullName = (action: ShortcutAction): string => t(`settings.shortcuts.full.${action}`)

  const stop = (): void => {
    setRecording(false)
    setLive('')
  }

  const save = async (accel: string): Promise<void> => {
    const owner = allActions.find(
      (a) => a !== props.action && accel !== '' && appConfig?.[a] === accel
    )
    if (owner) {
      setError(t('settings.shortcuts.taken', { action: fullName(owner) }))
      return
    }
    try {
      if (await registerShortcut(value, accel, props.action)) {
        setError(null)
        await patchAppConfig({ [props.action]: accel })
        window.electron.ipcRenderer.send('updateTrayMenu')
      } else {
        setError(t('settings.shortcuts.registerFailed'))
      }
    } catch (e) {
      setError(t('settings.shortcuts.registerError', { error: String(e) }))
    }
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (!recording) return
    e.preventDefault()
    e.stopPropagation()
    const { mods, key } = readKeys(e)
    if (mods.length === 0 && e.code === 'Escape') {
      stop()
      return
    }
    if (mods.length === 0 && e.code === 'Backspace') {
      stop()
      void save('')
      return
    }
    if (!key) {
      setLive(mods.join('+'))
      return
    }
    // a global shortcut without a modifier would take the key away from typing everywhere
    if (mods.length === 0 && !/^F\d+$/.test(key)) {
      setLive('')
      setError(t(isMac ? 'settings.shortcuts.needModifierMac' : 'settings.shortcuts.needModifier'))
      return
    }
    stop()
    void save([...mods, key].join('+'))
  }

  return (
    <Row
      id={`sc-${props.action}`}
      label={label}
      error={error}
      control={
        <>
          <button
            type="button"
            aria-label={`${fullName(props.action)}: ${
              value ? t('settings.shortcuts.change') : t('settings.shortcuts.set')
            }`}
            onClick={() => {
              setError(null)
              setRecording(true)
            }}
            onBlur={stop}
            onKeyDown={onKeyDown}
            onKeyUp={(e) => {
              if (recording && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) setLive('')
            }}
            className={cn(
              'inline-flex h-8 w-40 cursor-pointer items-center justify-center gap-1 rounded-lg border border-stroke bg-card/50 px-2.5 text-sm backdrop-blur-xl outline-none transition-colors hover:border-muted-foreground/50 focus-visible:ring-2 focus-visible:ring-ring/60',
              recording && 'settings-shortcut-recording border-stroke-power-on'
            )}
          >
            {recording ? (
              live ? (
                <Keys accel={live} />
              ) : (
                <span className="text-xs text-foreground/80">
                  {t('settings.shortcuts.pressKeys')}
                </span>
              )
            ) : value ? (
              <Keys accel={value} />
            ) : (
              <span className="text-muted-foreground">{t('settings.common.notSet')}</span>
            )}
          </button>
          {/* the slot keeps its width, so rows do not jump when a shortcut is set or cleared */}
          <div className="size-8">
            {value && !recording && (
              <IconAction label={t('settings.shortcuts.clear')} onClick={() => save('')}>
                <X />
              </IconAction>
            )}
          </div>
        </>
      }
    />
  )
}

const ShortcutsSection: React.FC = () => {
  const { t } = useTranslation()
  return (
    <Section title={t('settings.shortcuts.title')}>
      <p className="-mt-3 px-1 text-sm text-muted-foreground">{t('settings.shortcuts.hint')}</p>
      {groups.map((g) => (
        <Group key={g.title} title={t(`settings.shortcuts.groups.${g.title}`)}>
          {g.items.map((action) => (
            <ShortcutRow key={action} action={action} />
          ))}
        </Group>
      ))}
    </Section>
  )
}

export default ShortcutsSection
