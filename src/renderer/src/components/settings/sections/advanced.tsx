import React, { useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Button } from '@renderer/components/ui/button'
import { Spinner } from '@renderer/components/ui/spinner'
import ConfirmModal from '@renderer/components/base/base-confirm'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { createHeapSnapshot, relaunchApp } from '@renderer/utils/ipc'
import { Group, Row, Section, SwitchRow } from '../ui'

// what survives clearing the cache: losing them would change the language or replay the tour
const KEEP_ON_CLEAR = ['language', 'tourShown']

// Settings the app reads only as it starts
type RestartSetting = { key: 'disableGPU' | 'useWindowFrame'; value: boolean }

const AdvancedSection: React.FC = () => {
  const { t } = useTranslation()
  const { appConfig, patchAppConfig } = useAppConfig()
  const { disableGPU = false, useWindowFrame = false } = appConfig || {}
  const [confirm, setConfirm] = useState<RestartSetting | null>(null)
  const [snapshotting, setSnapshotting] = useState(false)

  const confirmTitle = (c: RestartSetting): string => {
    if (c.key === 'disableGPU') {
      return c.value ? t('settings.advanced.gpuOff') : t('settings.advanced.gpuOn')
    }
    return c.value ? t('settings.advanced.systemFrameOn') : t('settings.advanced.systemFrameOff')
  }

  return (
    <Section title={t('settings.advanced.title')}>
      <Group title={t('settings.advanced.display')}>
        <SwitchRow
          id="gpu"
          label={t('settings.advanced.gpuAcceleration')}
          description={t('settings.advanced.gpuAccelerationHint')}
          checked={!disableGPU}
          // the switch shows acceleration being on; the config stores the opposite
          onChange={(v) => setConfirm({ key: 'disableGPU', value: !v })}
        />
        <SwitchRow
          id="window-frame"
          label={t('settings.advanced.systemFrame')}
          description={t('settings.advanced.systemFrameHint')}
          checked={useWindowFrame}
          onChange={(v) => setConfirm({ key: 'useWindowFrame', value: v })}
        />
      </Group>

      <Group title={t('settings.advanced.tools')}>
        <Row
          id="clear-cache"
          label={t('settings.advanced.cache')}
          description={t('settings.advanced.cacheHint')}
          control={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const kept = KEEP_ON_CLEAR.map((k) => [k, localStorage.getItem(k)] as const)
                localStorage.clear()
                kept.forEach(([k, v]) => v !== null && localStorage.setItem(k, v))
                toast.success(t('settings.advanced.cacheCleared'))
              }}
            >
              {t('settings.advanced.clear')}
            </Button>
          }
        />
        <Row
          id="heap"
          label={t('settings.advanced.heapSnapshot')}
          description={t('settings.advanced.heapSnapshotHint')}
          control={
            <Button
              size="sm"
              variant="outline"
              disabled={snapshotting}
              aria-busy={snapshotting}
              onClick={async () => {
                setSnapshotting(true)
                try {
                  await createHeapSnapshot()
                  toast.success(t('settings.advanced.heapSaved'))
                } catch (e) {
                  toast.error(`${e}`)
                } finally {
                  setSnapshotting(false)
                }
              }}
            >
              {snapshotting && <Spinner />}
              {t('settings.advanced.create')}
            </Button>
          }
        />
      </Group>

      {confirm !== null && (
        <ConfirmModal
          title={confirmTitle(confirm)}
          description={t('settings.common.restartDescription')}
          onChange={(open) => !open && setConfirm(null)}
          buttons={[
            { key: 'cancel', text: t('common.cancel'), variant: 'ghost', onPress: () => {} },
            {
              key: 'restart',
              text: t('settings.common.restartNow'),
              onPress: async () => {
                await patchAppConfig({ [confirm.key]: confirm.value })
                await relaunchApp()
              }
            }
          ]}
        />
      )}
    </Section>
  )
}

export default AdvancedSection
