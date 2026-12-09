import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { CloudDownload, Copy, FilePenLine, Import } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { Spinner } from '@renderer/components/ui/spinner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import ConfirmModal from '@renderer/components/base/base-confirm'
import CSSEditorModal from '@renderer/components/settings/css-editor-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { platform } from '@renderer/utils/init'
import {
  applyTheme,
  copyEnv,
  createHeapSnapshot,
  fetchThemes,
  getFilePath,
  importThemes,
  relaunchApp,
  resolveThemes,
  writeTheme
} from '@renderer/utils/ipc'
import { Group, IconAction, RestartBadge, Row, Section, SwitchRow } from '../ui'

type Shell = 'bash' | 'powershell' | 'cmd' | 'nushell'
const SHELLS: { value: Shell; label: string }[] = [
  { value: 'bash', label: 'Bash / Zsh' },
  { value: 'powershell', label: 'PowerShell' },
  { value: 'cmd', label: 'CMD' },
  { value: 'nushell', label: 'Nushell' }
]

// what survives clearing the cache: losing them would change the language or replay the tour
const KEEP_ON_CLEAR = ['language', 'tourShown']

const AdvancedSection: React.FC = () => {
  const { t } = useTranslation()
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    disableGPU = false,
    customTheme = 'default.css',
    envType = [platform === 'win32' ? 'powershell' : 'bash']
  } = appConfig || {}
  const shell = (envType[0] ?? 'bash') as Shell
  const [confirmGpu, setConfirmGpu] = useState<boolean | null>(null)
  const [themes, setThemes] = useState<{ key: string; label: string }[]>()
  const [fetching, setFetching] = useState(false)
  const [cssOpen, setCssOpen] = useState(false)
  const [snapshotting, setSnapshotting] = useState(false)

  useEffect(() => {
    resolveThemes().then(setThemes)
  }, [])

  return (
    <Section title={t('settings.advanced.title')}>
      <Group title={t('settings.advanced.display')}>
        <SwitchRow
          id="gpu"
          label={t('settings.advanced.gpuAcceleration')}
          description={t('settings.advanced.gpuAccelerationHint')}
          badges={<RestartBadge />}
          checked={!disableGPU}
          // the switch shows acceleration being on; the config stores the opposite
          onChange={(v) => setConfirmGpu(!v)}
        />
        <Row
          id="css-theme"
          label={t('settings.advanced.cssTheme')}
          control={
            <>
              <IconAction
                label={t('settings.advanced.fetchThemes')}
                disabled={fetching}
                onClick={async () => {
                  setFetching(true)
                  try {
                    await fetchThemes()
                    setThemes(await resolveThemes())
                  } catch (e) {
                    toast.error(`${e}`)
                  } finally {
                    setFetching(false)
                  }
                }}
              >
                {fetching ? <Spinner /> : <CloudDownload />}
              </IconAction>
              <IconAction
                label={t('settings.advanced.importTheme')}
                onClick={async () => {
                  const files = await getFilePath(['css'])
                  if (!files) return
                  try {
                    await importThemes(files)
                    setThemes(await resolveThemes())
                  } catch (e) {
                    toast.error(`${e}`)
                  }
                }}
              >
                <Import />
              </IconAction>
              <IconAction label={t('settings.advanced.editTheme')} onClick={() => setCssOpen(true)}>
                <FilePenLine />
              </IconAction>
              {themes && (
                <Select
                  value={customTheme}
                  onValueChange={async (v) => {
                    try {
                      await patchAppConfig({ customTheme: v })
                    } catch (e) {
                      toast.error(`${e}`)
                    }
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-40"
                    aria-label={t('settings.advanced.cssTheme')}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {themes.map((theme) => (
                      <SelectItem key={theme.key} value={theme.key}>
                        {theme.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </>
          }
        />
      </Group>

      <Group title={t('settings.advanced.tools')}>
        <Row
          id="env"
          label={t('settings.advanced.terminalProxy')}
          control={
            <>
              <Select
                value={shell}
                onValueChange={(v) => patchAppConfig({ envType: [v as Shell] })}
              >
                <SelectTrigger size="sm" className="w-36" aria-label={t('settings.advanced.shell')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SHELLS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    await copyEnv(shell)
                    toast.success(t('settings.advanced.commandCopied'))
                  } catch (e) {
                    toast.error(`${e}`)
                  }
                }}
              >
                <Copy />
                {t('settings.advanced.copy')}
              </Button>
            </>
          }
        />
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

      {confirmGpu !== null && (
        <ConfirmModal
          title={confirmGpu ? t('settings.advanced.gpuOff') : t('settings.advanced.gpuOn')}
          description={t('settings.common.restartDescription')}
          onChange={(open) => !open && setConfirmGpu(null)}
          buttons={[
            { key: 'cancel', text: t('common.cancel'), variant: 'ghost', onPress: () => {} },
            {
              key: 'restart',
              text: t('settings.common.restartNow'),
              onPress: async () => {
                await patchAppConfig({ disableGPU: confirmGpu })
                await relaunchApp()
              }
            }
          ]}
        />
      )}
      {cssOpen && (
        <CSSEditorModal
          theme={customTheme}
          onCancel={() => setCssOpen(false)}
          onConfirm={async (css: string) => {
            await writeTheme(customTheme, css)
            await applyTheme(customTheme)
            setCssOpen(false)
          }}
        />
      )}
    </Section>
  )
}

export default AdvancedSection
