import React, { useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CirclePause,
  Ellipsis,
  RotateCw,
  Square,
  Trash2
} from 'lucide-react'
import { Button } from '@renderer/components/ui/button'
import { Spinner } from '@renderer/components/ui/spinner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import ConfirmModal from '@renderer/components/base/base-confirm'
import {
  deleteElevateTask,
  initService,
  installService,
  isUserCancelled,
  manualGrantCorePermition,
  restartAsAdmin,
  restartCore,
  restartService,
  revokeCorePermission,
  serviceStatus,
  startService,
  stopService,
  uninstallService
} from '@renderer/utils/ipc'
import { Row } from '../ui'

/*
 * The rows under «Как запускать ядро»: only the chosen way is shown. Each row says its state in
 * the second line and offers the one action that moves it on; while the first check runs it shows
 * «Проверка…» and no actions, so no wrong button flashes up.
 */

export type ServiceStatus = Awaited<ReturnType<typeof serviceStatus>>
type Build = 'mihomo' | 'mihomo-alpha'

// The state as the row's second line: the icon carries the tone, the words carry the meaning
export function StateLine(props: {
  icon: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <span className="flex items-start gap-1.5">
      <span aria-hidden className="flex h-[18px] shrink-0 items-center [&_svg]:size-3.5">
        {props.icon}
      </span>
      <span>{props.children}</span>
    </span>
  )
}

function Checking(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <StateLine icon={<Spinner className="text-muted-foreground" />}>
      {t('settings.core.checking')}
    </StateLine>
  )
}

/* ---------- service ---------- */

type ServiceAction = 'install' | 'init' | 'start' | 'restart' | 'stop' | 'uninstall'

const SERVICE_CALL: Record<ServiceAction, () => Promise<void>> = {
  install: installService,
  init: initService,
  start: startService,
  restart: restartService,
  stop: stopService,
  uninstall: uninstallService
}

// The action that moves each state on towards a running service
const NEXT: Partial<Record<ServiceStatus, ServiceAction>> = {
  'not-installed': 'install',
  stopped: 'start',
  'need-init': 'init',
  unknown: 'restart'
}

const SERVICE_ICON: Record<ServiceStatus, React.ReactNode> = {
  running: <CircleCheck className="text-success" />,
  stopped: <CirclePause className="text-warning" />,
  'not-installed': <CircleDashed className="text-warning" />,
  'need-init': <CircleAlert className="text-warning" />,
  unknown: <CircleAlert className="text-warning" />
}

const readServiceStatus = (): Promise<ServiceStatus> =>
  serviceStatus().catch(() => 'unknown' as const)

// A service that was just started takes a moment to answer
async function settledStatus(action: ServiceAction): Promise<ServiceStatus> {
  await new Promise((resolve) => setTimeout(resolve, 500))
  let status = await readServiceStatus()
  if (action !== 'stop' && action !== 'uninstall') {
    for (let retries = 5; retries > 0 && status === 'stopped'; retries--) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      status = await readServiceStatus()
    }
  }
  return status
}

export function ServiceRow(props: {
  // undefined until the first check returns
  status: ServiceStatus | undefined
  onStatus: (status: ServiceStatus) => void
  // moves a core that runs without the service over to it
  afterChange: () => Promise<void>
}): React.JSX.Element {
  const { t } = useTranslation()
  const { status } = props
  const [busy, setBusy] = useState<ServiceAction | null>(null)
  const [confirmUninstall, setConfirmUninstall] = useState(false)

  const run = async (action: ServiceAction): Promise<void> => {
    setBusy(action)
    try {
      await SERVICE_CALL[action]()
      props.onStatus(await settledStatus(action))
      toast.success(t(`settings.core.serviceDone.${action}`))
      if (action !== 'stop' && action !== 'uninstall') await props.afterChange()
    } catch (e) {
      // A dismissed password or UAC prompt is not an error
      if (!isUserCancelled(e)) toast.error(`${e}`)
      props.onStatus(await readServiceStatus())
    } finally {
      setBusy(null)
    }
  }

  const next = status && NEXT[status]
  const installed = status !== undefined && status !== 'not-installed'
  const canRestart = status === 'running' || status === 'need-init'
  const canStop = canRestart || status === 'unknown'

  return (
    <>
      <Row
        id="service"
        label={t('settings.core.serviceMode')}
        description={
          status === undefined ? (
            <Checking />
          ) : (
            <StateLine icon={SERVICE_ICON[status]}>
              {t(`settings.core.service.${status}`)}
            </StateLine>
          )
        }
        control={
          status !== undefined && (
            <>
              {next && (
                <Button
                  size="sm"
                  disabled={busy !== null}
                  aria-busy={busy === next}
                  onClick={() => run(next)}
                >
                  {busy === next && <Spinner />}
                  {t(`settings.core.serviceAction.${next}`)}
                </Button>
              )}
              {installed && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon-sm"
                      variant="outline"
                      disabled={busy !== null}
                      aria-busy={busy !== null && busy !== next}
                      aria-label={t('settings.core.serviceMore')}
                    >
                      {busy !== null && busy !== next ? <Spinner /> : <Ellipsis />}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {canRestart && (
                      <DropdownMenuItem onSelect={() => run('restart')}>
                        <RotateCw />
                        {t('settings.core.serviceAction.restart')}
                      </DropdownMenuItem>
                    )}
                    {canStop && (
                      <DropdownMenuItem onSelect={() => run('stop')}>
                        <Square />
                        {t('settings.core.serviceAction.stop')}
                      </DropdownMenuItem>
                    )}
                    {canStop && <DropdownMenuSeparator />}
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => setConfirmUninstall(true)}
                    >
                      <Trash2 />
                      {t('settings.core.serviceAction.uninstall')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </>
          )
        }
      />
      {confirmUninstall && (
        <ConfirmModal
          onChange={(open) => !open && setConfirmUninstall(false)}
          title={t('settings.core.uninstallTitle')}
          description={t('settings.core.uninstallDescription')}
          confirmText={t('settings.core.uninstallConfirm')}
          // closes at once; the row shows the progress
          onConfirm={() => {
            void run('uninstall')
          }}
        />
      )}
    </>
  )
}

/* ---------- Windows: the scheduled task that starts the app elevated ---------- */

export function TaskRow(props: {
  // undefined until the first check returns
  created: boolean | undefined
  onChange: () => Promise<unknown>
}): React.JSX.Element {
  const { t } = useTranslation()
  const { created } = props
  const [busy, setBusy] = useState(false)

  const act = async (): Promise<void> => {
    setBusy(true)
    try {
      if (!created) {
        // the app comes back elevated and creates the task on start
        await restartAsAdmin()
        return
      }
      await deleteElevateTask()
      toast.success(t('settings.core.taskRemoved'))
      await props.onChange()
      await restartCore()
    } catch (e) {
      if (!isUserCancelled(e)) toast.error(`${e}`)
      await props.onChange()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Row
      id="perm-status"
      label={t('settings.core.task')}
      description={
        created === undefined ? (
          <Checking />
        ) : created ? (
          <StateLine icon={<CircleCheck className="text-success" />}>
            {t('settings.core.taskOn')}
          </StateLine>
        ) : (
          <StateLine icon={<CircleDashed className="text-muted-foreground" />}>
            {t('settings.core.taskOff')}
          </StateLine>
        )
      }
      control={
        created !== undefined && (
          <Button
            size="sm"
            variant={created ? 'outline' : 'default'}
            disabled={busy}
            aria-busy={busy}
            onClick={act}
          >
            {busy && <Spinner />}
            {created ? t('settings.core.taskDelete') : t('settings.core.taskCreate')}
          </Button>
        )
      }
    />
  )
}

/* ---------- macOS and Linux: rights given to each core build ---------- */

function RightsRow(props: {
  build: Build
  label: string
  granted: boolean | undefined
  current: boolean
  onChange: () => Promise<unknown>
}): React.JSX.Element {
  const { t } = useTranslation()
  const { granted } = props
  const [busy, setBusy] = useState(false)

  const toggle = async (): Promise<void> => {
    setBusy(true)
    try {
      if (granted) {
        await revokeCorePermission([props.build])
        toast.success(t('settings.core.permissionRevoked'))
      } else {
        await manualGrantCorePermition([props.build])
        toast.success(t('settings.core.permissionGranted'))
      }
      await props.onChange()
      // the running core gets or loses the rights only when it starts again
      if (props.current) await restartCore()
    } catch (e) {
      if (!isUserCancelled(e)) toast.error(`${e}`)
      await props.onChange()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Row
      id={props.current ? 'perm-status' : undefined}
      label={props.label}
      description={
        granted === undefined ? (
          <Checking />
        ) : granted ? (
          <StateLine icon={<CircleCheck className="text-success" />}>
            {t('settings.core.permissionOn')}
          </StateLine>
        ) : (
          <StateLine icon={<CircleAlert className="text-warning" />}>
            {t('settings.core.permissionOff')}
          </StateLine>
        )
      }
      control={
        granted !== undefined && (
          <Button
            size="sm"
            variant={granted ? 'outline' : 'default'}
            disabled={busy}
            aria-busy={busy}
            onClick={toggle}
          >
            {busy && <Spinner />}
            {granted ? t('settings.core.revoke') : t('settings.core.grant')}
          </Button>
        )
      }
    />
  )
}

export function RightsRows(props: {
  // undefined until the first check returns
  rights: Record<Build, boolean> | undefined
  // the downloaded builds, undefined until known
  builds: Build[] | undefined
  current: string
  onChange: () => Promise<unknown>
}): React.JSX.Element {
  const { t } = useTranslation()
  const known = props.rights !== undefined && props.builds !== undefined
  // one build needs no name; with the alpha downloaded, each build gets its own row
  const builds = props.builds ?? ['mihomo']
  return (
    <>
      {builds.map((build) => (
        <RightsRow
          key={build}
          build={build}
          label={
            builds.length > 1 ? t(`settings.core.rightsOf.${build}`) : t('settings.core.permission')
          }
          granted={known ? props.rights?.[build] : undefined}
          current={build === props.current}
          onChange={props.onChange}
        />
      ))}
    </>
  )
}
