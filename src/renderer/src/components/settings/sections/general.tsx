import React from 'react'
import { toast } from 'sonner'
import useSWR from 'swr'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { Language, useLanguage } from '@renderer/hooks/use-language'
import { platform } from '@renderer/utils/init'
import { checkAutoRun, disableAutoRun, enableAutoRun } from '@renderer/utils/ipc'
import {
  Group,
  NumberInput,
  Row,
  Section,
  Segmented,
  SwitchRow,
  useDraft,
  useIntParser
} from '../ui'

const isMac = platform === 'darwin'
type BackgroundMode = NonNullable<AppConfig['autoLightweightMode']>

// Only hiding the window without stopping Electron can happen immediately.
const minDelayFor = (mode: BackgroundMode): number => (mode === 'tray' ? 0 : 5)

const GeneralSection: React.FC = () => {
  const { t, currentLanguage, changeLanguage, languages } = useLanguage()
  const intIn = useIntParser()
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    silentStart = false,
    autoCheckUpdate = false,
    autoLightweight = isMac,
    autoLightweightMode = isMac ? 'status' : 'core',
    autoLightweightDelay = isMac ? 30 : 60
  } = appConfig || {}
  const { data: autoRun, mutate: mutateAutoRun } = useSWR('checkAutoRun', checkAutoRun)

  const mode = !isMac && autoLightweightMode === 'status' ? 'tray' : autoLightweightMode
  const minDelay = minDelayFor(mode)
  const delay = useDraft(Math.max(autoLightweightDelay, minDelay), intIn(minDelay, 86400), (v) =>
    patchAppConfig({ autoLightweightDelay: v })
  )
  const changeMode = (next: BackgroundMode): Promise<void> =>
    patchAppConfig({
      autoLightweightMode: next,
      autoLightweightDelay: Math.max(autoLightweightDelay, minDelayFor(next))
    })

  return (
    <Section title={t('settings.general.title')}>
      <Group>
        <Row
          id="language"
          label={t('settings.general.language')}
          control={
            <Select value={currentLanguage} onValueChange={(v) => changeLanguage(v as Language)}>
              <SelectTrigger size="sm" className="w-44" aria-label={t('settings.general.language')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {languages.map((lang) => (
                  <SelectItem key={lang.value} value={lang.value}>
                    {lang.nativeLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
        <SwitchRow
          id="auto-update"
          label={t('settings.general.checkUpdates')}
          checked={autoCheckUpdate}
          onChange={(v) => patchAppConfig({ autoCheckUpdate: v })}
        />
      </Group>

      <Group title={t('settings.general.startup')}>
        <SwitchRow
          id="auto-start"
          label={t('settings.general.autoStart')}
          checked={!!autoRun}
          onChange={async (v) => {
            try {
              if (v) await enableAutoRun()
              else await disableAutoRun()
            } catch (e) {
              toast.error(`${e}`)
            } finally {
              mutateAutoRun()
            }
          }}
        />
        <SwitchRow
          id="silent-start"
          label={t('settings.general.silentStart')}
          checked={silentStart}
          onChange={(v) => patchAppConfig({ silentStart: v })}
        />
      </Group>

      <Group title={t('settings.general.background')}>
        <SwitchRow
          id="lightweight"
          label={t('settings.general.lightweight')}
          description={t('settings.general.lightweightHint')}
          checked={autoLightweight}
          onChange={(v) => patchAppConfig({ autoLightweight: v })}
        >
          <Row
            id="lightweight-mode"
            label={t('settings.general.keep')}
            description={mode === 'core' && t('settings.general.keepCoreHint')}
            control={
              isMac ? (
                <Select value={mode} onValueChange={(value) => changeMode(value as BackgroundMode)}>
                  <SelectTrigger size="sm" className="w-48" aria-label={t('settings.general.keep')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="core">{t('settings.general.keepCore')}</SelectItem>
                    <SelectItem value="status">{t('settings.general.keepCoreAndStatus')}</SelectItem>
                    <SelectItem value="tray">{t('settings.general.keepCoreAndMenu')}</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <Segmented
                  ariaLabel={t('settings.general.keep')}
                  value={mode}
                  onChange={changeMode}
                  options={[
                    { value: 'core', label: t('settings.general.keepCore') },
                    { value: 'tray', label: t('settings.general.keepCoreAndTray') }
                  ]}
                />
              )
            }
          />
          {mode === 'status' && (
            <p className="px-3.5 py-2.5 text-[13px] leading-[18px] text-muted-foreground text-pretty">
              {t('settings.general.keepStatusHint')}
            </p>
          )}
          <Row
            id="lightweight-delay"
            label={t('settings.general.after')}
            error={delay.error}
            control={
              <NumberInput
                field={delay}
                unit={t('settings.common.seconds')}
                ariaLabel={t('settings.general.after')}
              />
            }
          />
        </SwitchRow>
      </Group>
    </Section>
  )
}

export default GeneralSection
