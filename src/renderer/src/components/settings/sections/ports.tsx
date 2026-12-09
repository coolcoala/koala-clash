import React, { useState } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { Copy, ExternalLink, Eye, EyeOff, Network, RefreshCcw, RotateCcw } from 'lucide-react'
import { Input } from '@renderer/components/ui/input'
import { Spinner } from '@renderer/components/ui/spinner'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@renderer/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import InterfaceModal from '@renderer/components/mihomo/interface-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { platform } from '@renderer/utils/init'
import {
  getEffectivePorts,
  getInterfaces,
  mihomoHotReloadConfig,
  mihomoUpgradeUI
} from '@renderer/utils/ipc'
import { isValidListenAddress } from '@renderer/utils/validate'
import {
  Group,
  IconAction,
  ListRow,
  NumberInput,
  ProfileBadge,
  Row,
  Section,
  SwitchRow,
  useDraft,
  useIntParser
} from '../ui'

const PORTS: { key: MihomoPortKey; platforms?: NodeJS.Platform[] }[] = [
  { key: 'mixed-port' },
  { key: 'socks-port' },
  { key: 'port' },
  { key: 'redir-port', platforms: ['darwin', 'linux'] },
  { key: 'tproxy-port', platforms: ['linux'] }
]
const shownPorts = PORTS.filter((p) => !p.platforms || p.platforms.includes(platform))

const PANELS = [
  {
    name: 'zashboard',
    url: 'https://github.com/Zephyruso/zashboard/releases/latest/download/dist.zip'
  },
  {
    name: 'metacubexd',
    url: 'https://github.com/MetaCubeX/metacubexd/archive/refs/heads/gh-pages.zip'
  },
  {
    name: 'yacd-meta',
    url: 'https://github.com/MetaCubeX/Yacd-meta/archive/refs/heads/gh-pages.zip'
  },
  { name: 'yacd', url: 'https://github.com/haishanh/yacd/archive/refs/heads/gh-pages.zip' },
  {
    name: 'razord-meta',
    url: 'https://github.com/MetaCubeX/Razord-meta/archive/refs/heads/gh-pages.zip'
  }
]

const isPrivateIPv4 = (ip: string): boolean =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)

const generateSecret = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

const reload = async (): Promise<void> => {
  try {
    await mihomoHotReloadConfig()
  } catch (e) {
    toast.error(`${e}`)
  }
}

function PortRow(props: {
  portKey: MihomoPortKey
  ports?: Record<MihomoPortKey, MihomoPortInfo>
  onChanged: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const intIn = useIntParser()
  const { portKey: key, ports } = props
  const { appConfig, patchAppConfig } = useAppConfig()
  const { controledMihomoConfig, patchControledMihomoConfig } = useControledMihomoConfig()
  const { customPorts = [] } = appConfig || {}
  const info = ports?.[key]
  const value = info?.value ?? controledMihomoConfig?.[key] ?? 0
  const label = t(`settings.ports.names.${key}`)

  const field = useDraft(
    value,
    (s) => {
      const r = intIn(0, 65535)(s)
      if (!r.ok || r.value === 0) return r
      const clash = shownPorts.find((p) => p.key !== key && ports?.[p.key]?.value === r.value)
      if (clash) {
        return {
          ok: false,
          error: t('settings.ports.taken', {
            port: r.value,
            name: t(`settings.ports.names.${clash.key}`)
          })
        }
      }
      return r
    },
    async (v) => {
      // a port set here becomes the user's choice and stops following the profile
      if (!customPorts.includes(key)) await patchAppConfig({ customPorts: [...customPorts, key] })
      await patchControledMihomoConfig({ [key]: v })
      await reload()
      props.onChanged()
    }
  )

  return (
    <Row
      id={`port-${key}`}
      label={label}
      description={key === 'mixed-port' && t('settings.ports.mixedHint')}
      badges={info?.fromProfile && <ProfileBadge />}
      error={field.error}
      control={
        <>
          {/* keeps its width, so the field does not move when the reset appears */}
          <div className="size-8">
            {info && !info.fromProfile && info.profileValue !== undefined && (
              <IconAction
                label={t('settings.common.backToProfile', { value: info.profileValue })}
                onClick={async () => {
                  await patchAppConfig({ customPorts: customPorts.filter((k) => k !== key) })
                  await reload()
                  props.onChanged()
                }}
              >
                <RotateCcw />
              </IconAction>
            )}
          </div>
          <NumberInput field={field} ariaLabel={label} className="w-24" />
        </>
      }
    />
  )
}

const PortsSection: React.FC = () => {
  const { t } = useTranslation()
  const { controledMihomoConfig, patchControledMihomoConfig } = useControledMihomoConfig()
  const {
    authentication = [],
    'skip-auth-prefixes': skipAuthPrefixes = ['127.0.0.1/32'],
    'allow-lan': allowLan = false,
    'lan-allowed-ips': lanAllowedIps = [],
    'lan-disallowed-ips': lanDisallowedIps = [],
    'external-controller': externalController = '',
    'external-ui': externalUi = '',
    'external-ui-url': externalUiUrl = PANELS[0].url,
    'external-controller-cors': cors,
    secret = ''
  } = controledMihomoConfig || {}
  const {
    'allow-origins': allowOrigins = [],
    'allow-private-network': allowPrivateNetwork = true
  } = cors || {}
  // ['*'] is what mihomo stores for "any origin"; the list shows it as empty
  const origins = allowOrigins.length === 1 && allowOrigins[0] === '*' ? [] : allowOrigins

  const { data: ports, mutate: mutatePorts } = useSWR('getEffectivePorts', getEffectivePorts)
  const { data: interfaces } = useSWR(allowLan ? 'getInterfaces' : null, getInterfaces)
  const [interfacesOpen, setInterfacesOpen] = useState(false)
  const [showSecret, setShowSecret] = useState(false)
  const [upgradingUi, setUpgradingUi] = useState(false)

  const mixedPort = ports?.['mixed-port']?.value ?? controledMihomoConfig?.['mixed-port'] ?? 0
  const lanIp = Object.values(interfaces ?? {})
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal && isPrivateIPv4(i.address))?.address
  const lanAddress = lanIp && (mixedPort ? `${lanIp}:${mixedPort}` : lanIp)

  const patchAndReload = async (patch: Partial<MihomoConfig>): Promise<void> => {
    await patchControledMihomoConfig(patch)
    await reload()
  }

  const upgradeUi = async (): Promise<void> => {
    setUpgradingUi(true)
    try {
      await mihomoUpgradeUI()
      toast.success(t('settings.ports.panelUpdated'))
    } catch (e) {
      toast.error(`${e}`)
    } finally {
      setUpgradingUi(false)
    }
  }

  const openPanel = (): void => {
    const controller = externalController.startsWith(':')
      ? `127.0.0.1${externalController}`
      : externalController
    const [host, port] = controller.split(':')
    if (['zashboard', 'metacubexd'].some((k) => externalUiUrl.includes(k))) {
      open(`http://${controller}/ui/#/setup?hostname=${host}&port=${port}&secret=${secret}`)
    } else if (externalUiUrl.includes('Razord')) {
      open(`http://${controller}/ui/#/proxies?host=${host}&port=${port}&secret=${secret}`)
    } else if (secret) {
      open(`http://${controller}/ui/?hostname=${host}&port=${port}&secret=${secret}`)
    } else {
      open(`http://${controller}/ui/?hostname=${host}&port=${port}`)
    }
  }

  const controller = useDraft(
    externalController,
    (s) => {
      const r = isValidListenAddress(s)
      return r.ok
        ? { ok: true, value: s.trim() }
        : { ok: false, error: r.error ?? t('settings.ports.controllerFormat') }
    },
    (v) => patchAndReload({ 'external-controller': v })
  )
  const secretField = useDraft(
    secret,
    (s) => ({ ok: true, value: s }),
    (v) => patchAndReload({ secret: v })
  )

  return (
    <Section title={t('settings.ports.title')}>
      {interfacesOpen && <InterfaceModal onClose={() => setInterfacesOpen(false)} />}

      <Group title={t('settings.ports.ports')} description={t('settings.ports.portsHint')}>
        {shownPorts.map((p) => (
          <PortRow key={p.key} portKey={p.key} ports={ports} onChanged={() => mutatePorts()} />
        ))}
      </Group>

      <Group title={t('settings.ports.lan')}>
        <SwitchRow
          id="allow-lan"
          label={t('settings.ports.allowLan')}
          checked={allowLan}
          onChange={(v) => patchAndReload({ 'allow-lan': v })}
        >
          <Row
            id="lan-address"
            label={t('settings.ports.lanAddress')}
            control={
              <>
                {lanAddress && (
                  <>
                    <code className="rounded-md bg-foreground/10 px-2 py-1 font-mono text-[13px] select-text">
                      {lanAddress}
                    </code>
                    <IconAction
                      label={t('settings.ports.copyAddress')}
                      onClick={async () => {
                        await navigator.clipboard.writeText(lanAddress)
                        toast.success(t('settings.ports.copied', { value: lanAddress }))
                      }}
                    >
                      <Copy />
                    </IconAction>
                  </>
                )}
                <IconAction
                  label={t('settings.ports.allAddresses')}
                  onClick={() => setInterfacesOpen(true)}
                >
                  <Network />
                </IconAction>
              </>
            }
          />
          <ListRow
            id="lan-allowed"
            label={t('settings.ports.allowedIps')}
            items={lanAllowedIps}
            summary={lanAllowedIps.includes('0.0.0.0/0') ? t('settings.ports.everyone') : undefined}
            onSave={(list) => patchAndReload({ 'lan-allowed-ips': list })}
            dialog={{
              title: t('settings.ports.allowedIps'),
              description: t('settings.ports.allowedIpsHint'),
              placeholder: t('settings.ports.subnetPlaceholder')
            }}
          />
          <ListRow
            id="lan-denied"
            label={t('settings.ports.deniedIps')}
            items={lanDisallowedIps}
            emptyText={t('settings.ports.noDenied')}
            onSave={(list) => patchAndReload({ 'lan-disallowed-ips': list })}
            dialog={{
              title: t('settings.ports.deniedIps'),
              description: t('settings.ports.deniedIpsHint'),
              placeholder: t('settings.ports.subnetPlaceholder')
            }}
          />
        </SwitchRow>
      </Group>

      <Group title={t('settings.ports.auth')}>
        <ListRow
          id="auth"
          label={t('settings.ports.users')}
          items={authentication}
          emptyText={t('settings.ports.noPassword')}
          summary={
            authentication.length
              ? authentication.map((a) => a.split(':')[0]).join(t('settings.common.listSeparator'))
              : undefined
          }
          onSave={(list) => patchAndReload({ authentication: list })}
          dialog={{
            title: t('settings.ports.users'),
            placeholder: t('settings.ports.username'),
            pair: { placeholder: t('settings.ports.password') }
          }}
        />
        <ListRow
          id="skip-auth"
          label={t('settings.ports.skipAuth')}
          items={skipAuthPrefixes}
          onSave={(list) => patchAndReload({ 'skip-auth-prefixes': list })}
          dialog={{
            title: t('settings.ports.skipAuth'),
            placeholder: t('settings.ports.subnetPlaceholder'),
            lockFirst: true
          }}
        />
      </Group>

      <Group
        title={t('settings.ports.controller')}
        description={t('settings.ports.controllerHint')}
      >
        <Row
          id="controller"
          label={t('settings.ports.controllerAddress')}
          description={t('settings.ports.controllerAddressHint')}
          error={controller.error}
          control={
            <Input
              aria-label={t('settings.ports.controllerAddress')}
              placeholder="127.0.0.1:9090"
              className="h-8 w-44 font-mono text-[13px]"
              {...controller.inputProps}
            />
          }
          nestedOpen={externalController !== ''}
          nested={
            <>
              <Row
                id="secret"
                label={t('settings.ports.secret')}
                control={
                  <InputGroup className="h-8 w-60">
                    <InputGroupInput
                      aria-label={t('settings.ports.secret')}
                      type={showSecret ? 'text' : 'password'}
                      className="font-mono text-[13px]"
                      {...secretField.inputProps}
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        size="icon-xs"
                        aria-label={
                          showSecret
                            ? t('settings.ports.hideSecret')
                            : t('settings.ports.showSecret')
                        }
                        onClick={() => setShowSecret(!showSecret)}
                      >
                        {showSecret ? <EyeOff /> : <Eye />}
                      </InputGroupButton>
                      <InputGroupButton
                        size="icon-xs"
                        aria-label={t('settings.ports.newSecret')}
                        title={t('settings.ports.newSecret')}
                        onClick={() => patchAndReload({ secret: generateSecret() })}
                      >
                        <RefreshCcw />
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                }
              />
              <SwitchRow
                id="external-ui"
                label={t('settings.ports.webPanel')}
                description={t('settings.ports.webPanelHint', {
                  url: `http://${externalController.replace(/^:/, '127.0.0.1:')}/ui`
                })}
                checked={externalUi === 'ui'}
                onChange={(v) => patchAndReload({ 'external-ui': v ? 'ui' : undefined })}
              >
                <Row
                  id="external-ui-url"
                  label={t('settings.ports.panel')}
                  control={
                    <>
                      <IconAction
                        label={t('settings.ports.updatePanel')}
                        disabled={upgradingUi}
                        onClick={upgradeUi}
                      >
                        {upgradingUi ? <Spinner /> : <RefreshCcw />}
                      </IconAction>
                      <IconAction label={t('settings.ports.openPanel')} onClick={openPanel}>
                        <ExternalLink />
                      </IconAction>
                      <Select
                        value={externalUiUrl}
                        onValueChange={async (v) => {
                          await patchAndReload({ 'external-ui-url': v })
                          setTimeout(upgradeUi, 1000)
                        }}
                      >
                        <SelectTrigger
                          size="sm"
                          className="w-36"
                          aria-label={t('settings.ports.panel')}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PANELS.map((p) => (
                            <SelectItem key={p.url} value={p.url}>
                              {p.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </>
                  }
                />
              </SwitchRow>
              <ListRow
                id="cors"
                label={t('settings.ports.cors')}
                items={origins}
                emptyText={t('settings.ports.anyOrigin')}
                onSave={(list) =>
                  patchAndReload({
                    'external-controller-cors': {
                      ...cors,
                      'allow-origins': list.length === 0 ? ['*'] : list
                    }
                  })
                }
                dialog={{
                  title: t('settings.ports.cors'),
                  description: t('settings.ports.corsHint'),
                  placeholder: 'https://example.com'
                }}
              />
              <SwitchRow
                id="private-network"
                label={t('settings.ports.privateNetwork')}
                checked={allowPrivateNetwork}
                onChange={(v) =>
                  patchAndReload({
                    'external-controller-cors': { ...cors, 'allow-private-network': v }
                  })
                }
              />
            </>
          }
        />
      </Group>
    </Section>
  )
}

export default PortsSection
