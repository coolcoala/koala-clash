import React, { useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import useSWR from 'swr'
import dayjs from 'dayjs'
import { useShallow } from 'zustand/react/shallow'
import { CircleCheck, ExternalLink, GraduationCap, RefreshCw } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { Spinner } from '@renderer/components/ui/spinner'
import ConfirmModal from '@renderer/components/base/base-confirm'
import UpdaterModal from '@renderer/components/updater/updater-modal'
import { useUpdaterStore } from '@renderer/store/updater-store'
import { startTour } from '@renderer/utils/driver'
import { version } from '@renderer/utils/init'
import { cancelUpdate, checkUpdate, mihomoVersion, resetAppConfig } from '@renderer/utils/ipc'
import logo from '@renderer/assets/logo.png'
import { Group, Row, Section } from '../ui'

const AboutSection: React.FC = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: coreVersion } = useSWR('mihomoVersion', mihomoVersion)
  const [checking, setChecking] = useState(false)
  const [checkedAt, setCheckedAt] = useState<string | null>(null)
  const [update, setUpdate] = useState<{ version: string; changelog: string } | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const updateStatus = useUpdaterStore(
    useShallow((s) => ({ downloading: s.downloading, progress: s.progress, error: s.error }))
  )
  const resetUpdateStatus = useUpdaterStore((s) => s.reset)

  const onCheckUpdate = async (): Promise<void> => {
    setChecking(true)
    try {
      const latest = await checkUpdate()
      if (latest) {
        setUpdate({ version: latest.version, changelog: latest.changelog })
      } else {
        setCheckedAt(dayjs().format('LT'))
      }
    } catch (e) {
      toast.error(`${e}`)
    } finally {
      setChecking(false)
    }
  }

  return (
    <Section title={t('settings.about.title')}>
      {update && (
        <UpdaterModal
          onClose={() => setUpdate(null)}
          version={update.version}
          changelog={update.changelog}
          updateStatus={updateStatus}
          onCancel={async () => {
            try {
              await cancelUpdate()
              resetUpdateStatus()
            } catch {
              // the download may already be over
            }
          }}
        />
      )}

      <div className="flex flex-col gap-4 rounded-xl border border-stroke bg-card/50 p-5 shadow-sm backdrop-blur-xl">
        <div className="flex items-center gap-4">
          <img src={logo} alt="" className="size-14 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1">
            <div className="text-lg leading-6 font-semibold">Koala Clash</div>
            <div className="text-[13px] text-muted-foreground tabular-nums select-text">
              {t('settings.about.versions', {
                app: version,
                core: coreVersion?.version?.replace(/^v/, '') ?? '…'
              })}
            </div>
            <div aria-live="polite" className="mt-0.5 h-4 text-xs text-muted-foreground">
              {checkedAt && (
                <span className="inline-flex items-center gap-1">
                  <CircleCheck className="size-3.5 text-success" />
                  {t('settings.about.upToDate', { time: checkedAt })}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={checking} aria-busy={checking} onClick={onCheckUpdate}>
            {checking ? <Spinner /> : <RefreshCw />}
            {t('settings.about.checkUpdates')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              window.localStorage.setItem('tourShown', 'true')
              startTour(navigate)
            }}
          >
            <GraduationCap />
            {t('settings.about.tour')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => window.open('https://github.com/coolcoala/koala-clash')}
          >
            <ExternalLink />
            GitHub
          </Button>
        </div>
      </div>

      <Group title={t('settings.about.danger')} tone="danger">
        <Row
          id="reset"
          label={t('settings.about.reset')}
          description={t('settings.about.resetHint')}
          control={
            <Button
              size="sm"
              variant="outline"
              className="border-destructive/50 text-destructive hover:bg-destructive/10"
              onClick={() => setConfirmReset(true)}
            >
              {t('settings.about.resetButton')}
            </Button>
          }
        />
      </Group>

      {confirmReset && (
        <ConfirmModal
          onChange={(open) => !open && setConfirmReset(false)}
          title={t('settings.about.resetTitle')}
          description={t('settings.about.resetDescription')}
          confirmText={t('settings.about.resetConfirm')}
          onConfirm={resetAppConfig}
        />
      )}
    </Section>
  )
}

export default AboutSection
