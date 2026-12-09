import React, { useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useTheme } from 'next-themes'
import { RadioGroup } from 'radix-ui'
import { cn } from '@renderer/lib/utils'
import ConfirmModal from '@renderer/components/base/base-confirm'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { platform } from '@renderer/utils/init'
import {
  closeFloatingWindow,
  closeTrayIcon,
  isAlwaysOnTop,
  relaunchApp,
  setAlwaysOnTop,
  setDockVisible,
  showFloatingWindow,
  showTrayIcon
} from '@renderer/utils/ipc'
import { Group, InlineLink, Notice, RestartBadge, Row, Section, Segmented, SwitchRow } from '../ui'

// The window backgrounds the app itself uses, drawn small
function MiniWindow(props: { dark: boolean; className?: string }): React.JSX.Element {
  const surface = props.dark ? 'rgb(60 82 120 / 0.6)' : 'rgb(255 255 255 / 0.75)'
  return (
    <div
      className={cn('flex h-full w-full gap-1 p-1.5', props.className)}
      style={{ backgroundColor: props.dark ? '#080F16' : '#C5D4F1' }}
    >
      <div className="w-3 rounded-sm" style={{ backgroundColor: surface }} />
      <div className="flex flex-1 flex-col gap-1">
        {[0.9, 0.7, 0.8].map((w, i) => (
          <div
            key={i}
            className="h-2.5 rounded-sm"
            style={{ width: `${w * 100}%`, backgroundColor: surface }}
          />
        ))}
        <div className="mt-auto flex justify-end">
          <div className="h-2 w-4 rounded-full bg-gradient-to-r from-gradient-start-power-on to-gradient-end-power-on" />
        </div>
      </div>
    </div>
  )
}

function ThemePicker(): React.JSX.Element {
  const { t } = useTranslation()
  const { setTheme } = useTheme()
  const { appConfig, patchAppConfig } = useAppConfig()
  const { appTheme = 'system' } = appConfig || {}
  const options: { value: AppTheme; label: string }[] = [
    { value: 'system', label: t('settings.interface.themeSystem') },
    { value: 'light', label: t('settings.interface.themeLight') },
    { value: 'dark', label: t('settings.interface.themeDark') }
  ]
  return (
    <RadioGroup.Root
      value={appTheme}
      onValueChange={(v) => {
        setTheme(v)
        patchAppConfig({ appTheme: v as AppTheme })
      }}
      aria-label={t('settings.interface.theme')}
      className="grid grid-cols-3 gap-3 p-3"
    >
      {options.map((o) => (
        <RadioGroup.Item
          key={o.value}
          value={o.value}
          className="group flex cursor-pointer flex-col gap-2 rounded-lg p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-md border-2 border-stroke transition-colors group-hover:border-muted-foreground/50 group-data-[state=checked]:border-stroke-power-on">
            {o.value === 'system' ? (
              <div className="flex h-full">
                <MiniWindow dark={false} className="w-1/2 overflow-hidden" />
                <MiniWindow dark className="w-1/2 overflow-hidden" />
              </div>
            ) : (
              <MiniWindow dark={o.value === 'dark'} />
            )}
          </div>
          <span className="px-0.5 text-[13px] text-muted-foreground group-data-[state=checked]:font-medium group-data-[state=checked]:text-foreground">
            {o.label}
          </span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}

const InterfaceSection: React.FC = () => {
  const { t } = useTranslation()
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    useDockIcon = true,
    proxyInTray = true,
    useCustomTrayMenu = false,
    disableTray = false,
    showFloatingWindow: showFloating = false,
    spinFloatingIcon = true,
    useWindowFrame = false
  } = appConfig || {}
  const isMac = platform === 'darwin'
  const [onTop, setOnTop] = useState(false)
  const [confirmFrame, setConfirmFrame] = useState<boolean | null>(null)
  const [localShowFloating, setLocalShowFloating] = useState(showFloating)
  const floatingTimer = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    isAlwaysOnTop().then(setOnTop)
    return (): void => {
      if (floatingTimer.current) clearTimeout(floatingTimer.current)
    }
  }, [])

  useEffect(() => {
    setLocalShowFloating(showFloating)
  }, [showFloating])

  const onFloatingChange = async (value: boolean): Promise<void> => {
    if (floatingTimer.current) {
      clearTimeout(floatingTimer.current)
      floatingTimer.current = null
    }
    setLocalShowFloating(value)
    if (value) {
      await showFloatingWindow()
      // saved only once the window has come up, so a crashing window is not reopened on start
      floatingTimer.current = setTimeout(async () => {
        await patchAppConfig({ showFloatingWindow: true })
        floatingTimer.current = null
      }, 1000)
    } else {
      patchAppConfig({ showFloatingWindow: false })
      await closeFloatingWindow()
    }
  }

  return (
    <Section title={t('settings.interface.title')}>
      <Group title={t('settings.interface.theme')}>
        <ThemePicker />
      </Group>

      <Group title={t('settings.interface.window')}>
        <SwitchRow
          id="on-top"
          label={t('settings.interface.alwaysOnTop')}
          checked={onTop}
          onChange={async (v) => {
            await setAlwaysOnTop(v)
            setOnTop(await isAlwaysOnTop())
          }}
        />
        <SwitchRow
          id="window-frame"
          label={t('settings.interface.systemFrame')}
          description={t('settings.interface.systemFrameHint')}
          badges={<RestartBadge />}
          checked={useWindowFrame}
          onChange={(v) => setConfirmFrame(v)}
        />
      </Group>

      <Group title={isMac ? t('settings.interface.menuBarAndDock') : t('settings.interface.tray')}>
        <SwitchRow
          id="tray"
          label={isMac ? t('settings.interface.menuBarIcon') : t('settings.interface.trayIcon')}
          checked={!disableTray}
          onChange={async (v) => {
            await patchAppConfig({ disableTray: !v })
            if (v) showTrayIcon()
            else closeTrayIcon()
          }}
        >
          {/* On Linux the tray icon only has the system menu */}
          {platform !== 'linux' && (
            <Row
              id="tray-menu"
              label={t('settings.interface.menu')}
              description={useCustomTrayMenu && t('settings.interface.menuExtendedHint')}
              control={
                <Segmented
                  ariaLabel={t('settings.interface.menu')}
                  value={useCustomTrayMenu ? 'custom' : 'system'}
                  onChange={(v) => patchAppConfig({ useCustomTrayMenu: v === 'custom' })}
                  options={[
                    { value: 'custom', label: t('settings.interface.menuExtended') },
                    { value: 'system', label: t('settings.interface.menuSystem') }
                  ]}
                />
              }
              nestedOpen={!useCustomTrayMenu}
              nested={
                <SwitchRow
                  id="tray-node"
                  label={t('settings.interface.showCurrentNode')}
                  checked={proxyInTray}
                  onChange={(v) => patchAppConfig({ proxyInTray: v })}
                />
              }
            />
          )}
        </SwitchRow>
        {isMac && (
          <SwitchRow
            id="dock"
            label={t('settings.interface.dockIcon')}
            checked={useDockIcon}
            onChange={async (v) => {
              await patchAppConfig({ useDockIcon: v })
              setDockVisible(v)
            }}
          />
        )}
        {isMac && disableTray && !useDockIcon && (
          <Notice>
            <Trans
              i18nKey="settings.interface.noWayToOpen"
              components={{
                goto: <InlineLink section="shortcuts" rowId="sc-showWindowShortcut" />
              }}
            />
          </Notice>
        )}
      </Group>

      <Group title={t('settings.interface.floating')}>
        <SwitchRow
          id="floating"
          label={t('settings.interface.floating')}
          description={
            <Trans
              i18nKey="settings.interface.floatingHint"
              components={{ goto: <InlineLink section="advanced" rowId="gpu" /> }}
            />
          }
          checked={localShowFloating}
          onChange={onFloatingChange}
        >
          <SwitchRow
            id="spin"
            label={t('settings.interface.spinIcon')}
            checked={spinFloatingIcon}
            onChange={async (v) => {
              await patchAppConfig({ spinFloatingIcon: v })
              window.electron.ipcRenderer.send('updateFloatingWindow')
            }}
          />
        </SwitchRow>
      </Group>

      {confirmFrame !== null && (
        <ConfirmModal
          title={
            confirmFrame
              ? t('settings.interface.systemFrameOn')
              : t('settings.interface.systemFrameOff')
          }
          description={t('settings.common.restartDescription')}
          onChange={(open) => !open && setConfirmFrame(null)}
          buttons={[
            {
              key: 'cancel',
              text: t('common.cancel'),
              variant: 'ghost',
              onPress: () => {}
            },
            {
              key: 'restart',
              text: t('settings.common.restartNow'),
              onPress: async () => {
                await patchAppConfig({ useWindowFrame: confirmFrame })
                await relaunchApp()
              }
            }
          ]}
        />
      )}
    </Section>
  )
}

export default InterfaceSection
