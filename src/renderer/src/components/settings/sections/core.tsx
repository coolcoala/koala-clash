import React, { useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import PubSub from 'pubsub-js'
import { CloudDownload, Download } from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { Spinner } from '@renderer/components/ui/spinner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import ConfirmModal, { ConfirmButton } from '@renderer/components/base/base-confirm'
import PermissionModal from '@renderer/components/mihomo/permission-modal'
import ServiceModal from '@renderer/components/mihomo/service-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { platform } from '@renderer/utils/init'
import {
  checkAutoRun,
  checkCorePermission,
  checkElevateTask,
  deleteElevateTask,
  downloadAlphaCore,
  enableAutoRun,
  getEffectiveLogLevel,
  initService,
  installService,
  installedCores,
  isPortable,
  manualGrantCorePermition,
  mihomoApplyLogLevel,
  mihomoUpgrade,
  mihomoVersion,
  notDialogQuit,
  relaunchApp,
  restartAsAdmin,
  restartCore,
  restartService,
  revokeCorePermission,
  serviceStatus,
  startService,
  stopService,
  uninstallService
} from '@renderer/utils/ipc'
import {
  Group,
  InlineLink,
  NumberInput,
  ProfileBadge,
  RestartBadge,
  Row,
  Section,
  Segmented,
  StatusBadge,
  SwitchRow,
  useDraft,
  useIntParser
} from '../ui'

const isWin = platform === 'win32'
const LOG_LEVELS: LogLevel[] = ['silent', 'error', 'warning', 'info', 'debug']
const PRIORITIES: Priority[] = [
  'PRIORITY_HIGHEST',
  'PRIORITY_HIGH',
  'PRIORITY_ABOVE_NORMAL',
  'PRIORITY_NORMAL',
  'PRIORITY_BELOW_NORMAL',
  'PRIORITY_LOW'
]

const CoreSection: React.FC = () => {
  const { t } = useTranslation()
  const intIn = useIntParser()
  const { appConfig, patchAppConfig } = useAppConfig()
  const { controledMihomoConfig, patchControledMihomoConfig } = useControledMihomoConfig()
  const {
    core = 'mihomo',
    maxLogDays = 7,
    corePermissionMode = 'elevated',
    customLogLevel = false,
    useHotReloadProfile = true,
    diffWorkDir = false,
    mihomoCpuPriority = 'PRIORITY_NORMAL'
  } = appConfig || {}
  const { ipv6 = false, 'log-level': controledLogLevel = 'info' } = controledMihomoConfig || {}

  const { data: version, mutate: mutateVersion } = useSWR('mihomoVersion', mihomoVersion)
  const { data: cores, mutate: mutateCores } = useSWR('installedCores', installedCores)
  const { data: logLevelInfo, mutate: mutateLogLevel } = useSWR(
    'getEffectiveLogLevel',
    getEffectiveLogLevel
  )
  const { data: permitted, mutate: mutatePermission } = useSWR(
    ['corePermissionStatus', core],
    () =>
      isWin
        ? checkElevateTask()
        : checkCorePermission().then((r) => r[core as 'mihomo' | 'mihomo-alpha'])
  )
  const { data: portable } = useSWR('isPortable', isPortable)
  const { data: service, mutate: mutateService } = useSWR('serviceStatus', () =>
    serviceStatus().catch(() => undefined)
  )

  // the level mihomo actually uses, which may come from the profile
  const logLevel = logLevelInfo?.value ?? controledLogLevel
  const alphaInstalled = !cores || cores.includes('mihomo-alpha')
  // Picking the alpha core before it is downloaded only offers the download, the running core stays
  const [pendingAlpha, setPendingAlpha] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [upgrading, setUpgrading] = useState(false)
  const [dialog, setDialog] = useState<'permission' | 'service' | 'grant' | 'ungrant' | null>(null)
  const [pendingMode, setPendingMode] = useState<'elevated' | 'service'>('elevated')

  const logDays = useDraft(maxLogDays, intIn(1, 365), (v) => patchAppConfig({ maxLogDays: v }))

  const changeWithRestart = async (patch: Partial<AppConfig>): Promise<void> => {
    try {
      await patchAppConfig(patch)
      await restartCore()
      PubSub.publish('mihomo-core-changed')
      await mutateVersion()
    } catch (e) {
      toast.error(`${e}`)
    }
  }

  const onCoreChange = (value: string): void => {
    const pending = value === 'mihomo-alpha' && !alphaInstalled
    setPendingAlpha(pending)
    if (!pending && value !== core) changeWithRestart({ core: value as typeof core })
  }

  const onAlphaDownload = async (): Promise<void> => {
    setDownloading(true)
    try {
      await downloadAlphaCore()
      // Installers authorize the bundled cores, a downloaded one has to ask on its own. The service
      // runs any core with its own rights.
      if (!isWin && corePermissionMode !== 'service') {
        // Declining only leaves the core unauthorized, which the permission dialog can fix later
        await manualGrantCorePermition(['mihomo-alpha']).catch(() => {})
      }
      await mutateCores()
      setPendingAlpha(false)
      await changeWithRestart({ core: 'mihomo-alpha' })
    } catch (e) {
      toast.error(`${e}`)
    } finally {
      setDownloading(false)
    }
  }

  const onUpgrade = async (): Promise<void> => {
    setUpgrading(true)
    try {
      await mihomoUpgrade()
      setTimeout(() => {
        PubSub.publish('mihomo-core-changed')
        mutateVersion()
      }, 2000)
    } catch (e) {
      if (typeof e === 'string' && e.includes('already using latest version')) {
        toast.success(t('settings.core.alreadyLatest'))
      } else {
        toast.error(`${e}`)
      }
    } finally {
      setUpgrading(false)
    }
  }

  // The core moves to the service once it works; until then the service dialog offers to set it up
  const switchToService = async (): Promise<void> => {
    await patchAppConfig({ corePermissionMode: 'service' })
    // Autorun moves from the elevated task to the Run key
    if (isWin && (await checkAutoRun())) await enableAutoRun()
    const status = await serviceStatus().catch(() => undefined)
    await mutateService(status)
    if (status === 'running') await restartCore()
    else setDialog('service')
  }

  // A core running without the service, e.g. before it was set up, moves to it
  const afterServiceChange = async (): Promise<void> => {
    if (corePermissionMode !== 'service') return
    if ((await serviceStatus().catch(() => undefined)) === 'running') await restartCore()
  }

  const onPermissionModeChange = async (mode: 'elevated' | 'service'): Promise<void> => {
    try {
      if (!isWin) {
        await patchAppConfig({ corePermissionMode: mode })
        if (mode === 'service') await switchToService()
        // Takes the core back from the service
        else await restartCore()
        return
      }
      setPendingMode(mode)
      if (mode === 'elevated') setDialog('grant')
      else if (await checkElevateTask()) setDialog('ungrant')
      else await switchToService()
    } catch (e) {
      toast.error(`${e}`)
    }
  }

  const ungrantButtons: ConfirmButton[] = [
    { key: 'cancel', text: t('common.cancel'), variant: 'ghost', onPress: () => {} },
    {
      key: 'confirm',
      text: isWin ? t('settings.core.ungrantNoRestart') : t('settings.core.ungrantConfirm'),
      variant: 'destructive',
      onPress: async () => {
        try {
          if (isWin) await deleteElevateTask()
          else await revokeCorePermission()
          await mutatePermission()
          await switchToService()
        } catch (e) {
          toast.error(`${e}`)
        }
      }
    },
    ...(isWin
      ? [
          {
            key: 'cancel-and-restart',
            text: t('settings.core.ungrantAndRestart'),
            variant: 'destructive' as const,
            onPress: async (): Promise<void> => {
              try {
                await deleteElevateTask()
                await patchAppConfig({ corePermissionMode: pendingMode })
                // Autorun moves from the elevated task to the Run key
                if (await checkAutoRun()) await enableAutoRun()
                await relaunchApp()
              } catch (e) {
                toast.error(`${e}`)
              }
            }
          }
        ]
      : [])
  ]

  const permissionLabel = isWin ? t('settings.core.task') : t('settings.core.permission')
  const permissionStatus =
    permitted === undefined ? null : (
      <StatusBadge tone={permitted ? 'success' : 'warning'}>
        {permitted
          ? isWin
            ? t('settings.core.taskOn')
            : t('settings.core.permissionOn')
          : isWin
            ? t('settings.core.taskOff')
            : t('settings.core.permissionOff')}
      </StatusBadge>
    )
  const serviceStatusBadge =
    service === undefined ? null : (
      <StatusBadge tone={service === 'running' ? 'success' : 'muted'}>
        {t(`settings.core.service.${service}`)}
      </StatusBadge>
    )
  const logLevelLabel = (level?: LogLevel): string =>
    level ? t(`settings.core.logLevels.${level}`) : ''

  return (
    <Section title={t('settings.core.title')}>
      <Group title={t('settings.core.build')}>
        <Row
          id="core"
          label={t('settings.core.core')}
          description={
            pendingAlpha
              ? t('settings.core.alphaPending')
              : version?.version &&
                t('settings.core.version', { version: version.version.replace(/^v/, '') })
          }
          control={
            <>
              {pendingAlpha && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={downloading}
                  aria-busy={downloading}
                  onClick={onAlphaDownload}
                >
                  {downloading ? <Spinner /> : <Download />}
                  {t('settings.core.download')}
                </Button>
              )}
              <Select value={pendingAlpha ? 'mihomo-alpha' : core} onValueChange={onCoreChange}>
                <SelectTrigger size="sm" className="w-44" aria-label={t('settings.core.core')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mihomo">{t('settings.core.stable')}</SelectItem>
                  <SelectItem value="mihomo-alpha">
                    {t('settings.core.alpha')}
                    {!alphaInstalled && (
                      <span className="text-muted-foreground">
                        · {t('settings.core.notDownloaded')}
                      </span>
                    )}
                  </SelectItem>
                </SelectContent>
              </Select>
            </>
          }
        />
        <Row
          id="core-update"
          label={t('settings.core.update')}
          control={
            <Button
              size="sm"
              variant="outline"
              disabled={upgrading || pendingAlpha}
              aria-busy={upgrading}
              onClick={onUpgrade}
            >
              {upgrading ? <Spinner /> : <CloudDownload />}
              {t('settings.core.check')}
            </Button>
          }
        />
      </Group>

      <Group title={t('settings.core.rights')}>
        <Row
          id="perm-mode"
          label={t('settings.core.howToRun')}
          control={
            <Segmented
              ariaLabel={t('settings.core.howToRun')}
              value={corePermissionMode}
              onChange={onPermissionModeChange}
              options={[
                {
                  value: 'elevated',
                  label: isWin ? t('settings.core.taskScheduler') : t('settings.core.elevated')
                },
                {
                  value: 'service',
                  label: t('settings.core.serviceShort'),
                  disabled: portable,
                  hint: portable ? t('settings.core.servicePortable') : undefined
                }
              ]}
            />
          }
        />
        <Row
          id="perm-status"
          label={permissionLabel}
          description={isWin ? t('settings.core.taskHint') : t('settings.core.permissionHint')}
          control={
            <>
              {permissionStatus}
              <Button size="sm" variant="outline" onClick={() => setDialog('permission')}>
                {t('settings.core.manage')}
              </Button>
            </>
          }
        />
        <Row
          id="service"
          label={t('settings.core.serviceMode')}
          control={
            <>
              {serviceStatusBadge}
              <Button size="sm" variant="outline" onClick={() => setDialog('service')}>
                {t('settings.core.manage')}
              </Button>
            </>
          }
        />
      </Group>

      <Group title={t('settings.core.logs')}>
        <Row
          id="log-level"
          label={t('settings.core.logLevel')}
          badges={logLevelInfo?.fromProfile && <ProfileBadge />}
          description={
            logLevelInfo &&
            !logLevelInfo.fromProfile &&
            logLevelInfo.profileValue !== undefined && (
              <InlineLink
                onClick={async () => {
                  await patchAppConfig({ customLogLevel: false })
                  try {
                    await mihomoApplyLogLevel()
                  } catch (e) {
                    toast.error(`${e}`)
                  }
                  await mutateLogLevel()
                }}
              >
                {t('settings.common.backToProfile', {
                  value: logLevelLabel(logLevelInfo.profileValue)
                })}
              </InlineLink>
            )
          }
          control={
            <Select
              value={logLevel}
              onValueChange={async (v) => {
                // a picked level becomes the user's choice and stops following the profile
                if (!customLogLevel) await patchAppConfig({ customLogLevel: true })
                await patchControledMihomoConfig({ 'log-level': v as LogLevel })
                await mutateLogLevel()
              }}
            >
              <SelectTrigger size="sm" className="w-44" aria-label={t('settings.core.logLevel')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOG_LEVELS.map((level) => (
                  <SelectItem key={level} value={level}>
                    {logLevelLabel(level)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
        <Row
          id="log-days"
          label={t('settings.core.keepLogs')}
          error={logDays.error}
          control={
            <NumberInput
              field={logDays}
              unit={t('settings.common.days', { count: maxLogDays })}
              ariaLabel={t('settings.core.keepLogs')}
            />
          }
        />
      </Group>

      <Group title={t('settings.core.behavior')}>
        <SwitchRow
          id="ipv6"
          label="IPv6"
          checked={ipv6}
          onChange={(v) => patchControledMihomoConfig({ ipv6: v })}
        />
        <SwitchRow
          id="hot-reload"
          label={t('settings.core.hotReload')}
          checked={useHotReloadProfile}
          onChange={(v) => patchAppConfig({ useHotReloadProfile: v })}
        />
        <SwitchRow
          id="work-dir"
          label={t('settings.core.workDir')}
          description={t('settings.core.workDirHint')}
          checked={diffWorkDir}
          onChange={(v) => patchAppConfig({ diffWorkDir: v })}
        />
        {isWin && (
          <Row
            id="priority"
            label={t('settings.core.priority')}
            badges={<RestartBadge core />}
            control={
              <Select
                value={mihomoCpuPriority}
                onValueChange={(v) => changeWithRestart({ mihomoCpuPriority: v as Priority })}
              >
                <SelectTrigger size="sm" className="w-44" aria-label={t('settings.core.priority')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {t(`settings.core.priorities.${p}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          />
        )}
      </Group>

      {dialog === 'grant' && (
        <ConfirmModal
          onChange={(open) => !open && setDialog(null)}
          title={t('settings.core.grantTitle')}
          description={t('settings.core.grantDescription')}
          buttons={[
            { key: 'cancel', text: t('common.cancel'), variant: 'ghost', onPress: () => {} },
            {
              key: 'quit',
              text: t('settings.core.grantConfirm'),
              onPress: async () => {
                await patchAppConfig({
                  corePermissionMode: pendingMode,
                  // Asking for the task schedule again overrides an earlier refusal to elevate
                  elevationDeclined: false
                })
                await notDialogQuit()
              }
            }
          ]}
        />
      )}
      {dialog === 'ungrant' && (
        <ConfirmModal
          onChange={(open) => !open && setDialog(null)}
          title={t('settings.core.ungrantTitle')}
          description={t('settings.core.ungrantDescription')}
          buttons={ungrantButtons}
        />
      )}
      {dialog === 'permission' && (
        <PermissionModal
          onChange={(open) => {
            if (open) return
            setDialog(null)
            mutatePermission()
          }}
          onRevoke={async () => {
            if (isWin) {
              await deleteElevateTask()
              toast.success(t('settings.core.taskRemoved'))
            } else {
              await revokeCorePermission()
              toast.success(t('settings.core.permissionRevoked'))
            }
            await restartCore()
          }}
          onGrant={async () => {
            if (isWin) {
              await restartAsAdmin()
              return
            }
            await manualGrantCorePermition()
            toast.success(t('settings.core.permissionGranted'))
            await restartCore()
          }}
        />
      )}
      {dialog === 'service' && (
        <ServiceModal
          onChange={(open) => {
            if (open) return
            setDialog(null)
            mutateService()
          }}
          onInit={async () => {
            await initService()
            toast.success(t('settings.core.serviceDone.init'))
            await afterServiceChange()
          }}
          onInstall={async () => {
            await installService()
            toast.success(t('settings.core.serviceDone.install'))
            await afterServiceChange()
          }}
          onUninstall={async () => {
            await uninstallService()
            toast.success(t('settings.core.serviceDone.uninstall'))
          }}
          onStart={async () => {
            await startService()
            toast.success(t('settings.core.serviceDone.start'))
            await afterServiceChange()
          }}
          onRestart={async () => {
            await restartService()
            toast.success(t('settings.core.serviceDone.restart'))
            await afterServiceChange()
          }}
          onStop={async () => {
            await stopService()
            toast.success(t('settings.core.serviceDone.stop'))
          }}
        />
      )}
    </Section>
  )
}

export default CoreSection
