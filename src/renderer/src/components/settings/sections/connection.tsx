import React, { useState } from 'react'
import { toast } from 'sonner'
import { Trans, useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { Spinner } from '@renderer/components/ui/spinner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import PacEditorModal from '@renderer/components/sysproxy/pac-editor-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { platform } from '@renderer/utils/init'
import {
  getCurrentSSID,
  mihomoHotReloadConfig,
  openUWPTool,
  restartCore,
  setupFirewall,
  startNetworkDetection,
  stopNetworkDetection,
  triggerSysProxy,
  updateTrayIcon
} from '@renderer/utils/ipc'
import {
  Group,
  InlineLink,
  ListRow,
  Notice,
  NumberInput,
  Row,
  Section,
  Segmented,
  SwitchRow,
  ToggleCard,
  useDraft,
  useIntParser
} from '../ui'

const defaultPacScript = `
function FindProxyForURL(url, host) {
  return "PROXY 127.0.0.1:%mixed-port%; SOCKS5 127.0.0.1:%mixed-port%; DIRECT;";
}
`

const defaultBypass: string[] =
  platform === 'linux'
    ? ['localhost', '.local', '127.0.0.1/8', '192.168.0.0/16', '10.0.0.0/8', '172.16.0.0/12', '::1']
    : platform === 'darwin'
      ? [
          '127.0.0.1/8',
          '192.168.0.0/16',
          '10.0.0.0/8',
          '172.16.0.0/12',
          'localhost',
          '*.local',
          '*.crashlytics.com',
          '<local>'
        ]
      : [
          'localhost',
          '127.*',
          '192.168.*',
          '10.*',
          ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*`),
          '<local>'
        ]

const refreshTray = async (): Promise<void> => {
  window.electron.ipcRenderer.send('updateFloatingWindow')
  window.electron.ipcRenderer.send('updateTrayMenu')
  await updateTrayIcon()
}

const ConnectionSection: React.FC = () => {
  const { t } = useTranslation()
  const intIn = useIntParser()
  const { appConfig, patchAppConfig } = useAppConfig()
  const { controledMihomoConfig, patchControledMihomoConfig } = useControledMihomoConfig()
  const {
    mainSwitchMode = 'tun',
    proxyMode = false,
    onlyActiveDevice = false,
    autoSetDNSMode = 'exec',
    pauseSSID = [],
    networkDetection = false,
    networkDetectionInterval = 10,
    networkDetectionBypass = ['VMware', 'vEthernet']
  } = appConfig || {}
  const sysProxy: Required<ISysProxyConfig> = {
    enable: appConfig?.sysProxy?.enable ?? true,
    host: appConfig?.sysProxy?.host ?? '',
    mode: appConfig?.sysProxy?.mode ?? 'manual',
    bypass: appConfig?.sysProxy?.bypass ?? defaultBypass,
    pacScript: appConfig?.sysProxy?.pacScript ?? defaultPacScript,
    settingMode: appConfig?.sysProxy?.settingMode ?? 'exec',
    guard: appConfig?.sysProxy?.guard ?? false
  }
  const { tun, 'mixed-port': mixedPort = 0 } = controledMihomoConfig || {}
  const proxyBlocked = sysProxy.enable && sysProxy.mode === 'manual' && mixedPort == 0

  const { data: currentSSID } = useSWR('getCurrentSSID', () =>
    getCurrentSSID().catch(() => undefined)
  )
  const [pacOpen, setPacOpen] = useState(false)
  const [firewallBusy, setFirewallBusy] = useState(false)

  const onTunChange = async (enable: boolean): Promise<void> => {
    try {
      await patchControledMihomoConfig({ tun: { enable } })
      await refreshTray()
    } catch (e) {
      toast.error(`${e}`)
    }
  }

  const onProxyModeChange = async (enable: boolean): Promise<void> => {
    if (enable && proxyBlocked) return
    try {
      if (enable) {
        await patchAppConfig({ proxyMode: true })
        await mihomoHotReloadConfig()
        if (sysProxy.enable) await triggerSysProxy(true, onlyActiveDevice)
      } else {
        if (sysProxy.enable) await triggerSysProxy(false, onlyActiveDevice)
        await patchAppConfig({ proxyMode: false })
        await mihomoHotReloadConfig()
      }
      await refreshTray()
    } catch (e) {
      toast.error(`${e}`)
    }
  }

  // Settings of the system proxy apply at once; while it is on, the system gets them again
  const patchSysProxy = async (patch: Partial<ISysProxyConfig>): Promise<void> => {
    const next = { ...sysProxy, ...patch }
    await patchAppConfig({ sysProxy: next })
    if (!proxyMode) return
    try {
      if (next.enable) {
        await triggerSysProxy(true, onlyActiveDevice)
      } else if (sysProxy.enable) {
        await triggerSysProxy(false, onlyActiveDevice)
      }
      await refreshTray()
    } catch (e) {
      toast.error(`${e}`)
      if (next.enable && !sysProxy.enable) {
        await patchAppConfig({ sysProxy: { ...next, enable: false } })
      }
    }
  }

  const host = useDraft(
    sysProxy.host,
    (v) => ({ ok: true, value: v.trim() }),
    (v) => patchSysProxy({ host: v })
  )
  const interval = useDraft(networkDetectionInterval, intIn(1, 3600), async (v) => {
    await patchAppConfig({ networkDetectionInterval: v })
    await startNetworkDetection()
  })

  return (
    <Section title={t('settings.connection.title')}>
      <Group>
        <Row
          id="main-switch"
          label={t('settings.connection.mainMode')}
          description={t('settings.connection.mainModeHint')}
          control={
            <Segmented
              ariaLabel={t('settings.connection.mainMode')}
              value={mainSwitchMode}
              onChange={(v) => patchAppConfig({ mainSwitchMode: v })}
              options={[
                { value: 'tun', label: t('settings.connection.tun') },
                { value: 'sysproxy', label: t('settings.connection.sysProxy') }
              ]}
            />
          }
        />
        <ListRow
          id="pause-ssid"
          label={t('settings.connection.directOnWifi')}
          items={pauseSSID}
          onSave={(list) => patchAppConfig({ pauseSSID: list })}
          dialog={{
            title: t('settings.connection.directOnWifiTitle'),
            placeholder: t('settings.connection.ssidPlaceholder'),
            extraActions: (list, setList) =>
              currentSSID &&
              !list.includes(currentSSID) && (
                <Button size="sm" variant="ghost" onClick={() => setList([...list, currentSSID])}>
                  {t('settings.connection.addCurrentSsid', { ssid: currentSSID })}
                </Button>
              )
          }}
        />
        <SwitchRow
          id="network-detection"
          label={t('settings.connection.stopCoreOffline')}
          description={t('settings.connection.stopCoreOfflineHint')}
          checked={networkDetection}
          onChange={async (v) => {
            await patchAppConfig({ networkDetection: v })
            if (v) await startNetworkDetection()
            else await stopNetworkDetection()
          }}
        >
          <Row
            id="detect-interval"
            label={t('settings.connection.checkEvery')}
            error={interval.error}
            control={
              <NumberInput
                field={interval}
                unit={t('settings.common.seconds')}
                ariaLabel={t('settings.connection.checkEvery')}
              />
            }
          />
          <ListRow
            id="detect-bypass"
            label={t('settings.connection.ignoreAdapters')}
            items={networkDetectionBypass}
            onSave={async (list) => {
              await patchAppConfig({ networkDetectionBypass: list })
              await startNetworkDetection()
            }}
            dialog={{
              title: t('settings.connection.ignoreAdaptersTitle'),
              description: t('settings.connection.ignoreAdaptersHint'),
              placeholder: t('settings.connection.adapterPlaceholder')
            }}
          />
        </SwitchRow>
      </Group>

      <section className="flex flex-col gap-2" aria-label={t('settings.connection.methods')}>
        <h3 className="px-1 text-[13px] font-medium text-muted-foreground">
          {t('settings.connection.methods')}
        </h3>
        <div className="flex flex-col gap-3">
          <ToggleCard
            id="tun"
            title={t('settings.connection.tun')}
            description={t('settings.connection.tunHint')}
            checked={!!tun?.enable}
            onChange={onTunChange}
          >
            {platform === 'darwin' && (
              <Row
                id="tun-dns"
                label={t('settings.connection.systemDns')}
                description={t('settings.connection.systemDnsHint')}
                control={
                  <Select
                    value={autoSetDNSMode}
                    onValueChange={(v) =>
                      patchAppConfig({ autoSetDNSMode: v as 'none' | 'exec' | 'service' })
                    }
                  >
                    <SelectTrigger
                      size="sm"
                      className="w-44"
                      aria-label={t('settings.connection.systemDns')}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t('settings.connection.dnsNone')}</SelectItem>
                      <SelectItem value="exec">{t('settings.connection.byCommand')}</SelectItem>
                      <SelectItem value="service">{t('settings.connection.byService')}</SelectItem>
                    </SelectContent>
                  </Select>
                }
              />
            )}
            {platform === 'win32' && (
              <Row
                id="tun-firewall"
                label={t('settings.connection.firewall')}
                description={t('settings.connection.firewallHint')}
                control={
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={firewallBusy}
                    aria-busy={firewallBusy}
                    onClick={async () => {
                      setFirewallBusy(true)
                      try {
                        await setupFirewall()
                        await restartCore()
                        toast.success(t('settings.connection.firewallDone'))
                      } catch (e) {
                        toast.error(`${e}`)
                      } finally {
                        setFirewallBusy(false)
                      }
                    }}
                  >
                    {firewallBusy && <Spinner />}
                    {t('settings.connection.firewallRecreate')}
                  </Button>
                }
              />
            )}
          </ToggleCard>

          <ToggleCard
            id="sysproxy"
            title={t('settings.connection.sysProxy')}
            description={t('settings.connection.sysProxyHint')}
            checked={proxyMode && !proxyBlocked}
            switchDisabled={proxyBlocked}
            onChange={onProxyModeChange}
          >
            {proxyBlocked && (
              <Notice>
                <Trans
                  i18nKey="settings.connection.mixedPortOff"
                  components={{ goto: <InlineLink section="ports" rowId="port-mixed-port" /> }}
                />
              </Notice>
            )}
            <SwitchRow
              id="write-sysproxy"
              label={t('settings.connection.writeSysProxy')}
              description={
                !sysProxy.enable && t('settings.connection.writeSysProxyOff', { port: mixedPort })
              }
              checked={sysProxy.enable}
              onChange={(v) => patchSysProxy({ enable: v })}
            >
              <Row
                id="sysproxy-mode"
                label={t('settings.connection.whatToProxy')}
                control={
                  <Segmented
                    ariaLabel={t('settings.connection.whatToProxy')}
                    value={sysProxy.mode}
                    onChange={(v) => patchSysProxy({ mode: v })}
                    options={[
                      { value: 'manual', label: t('settings.connection.allButBypass') },
                      { value: 'auto', label: t('settings.connection.pac') }
                    ]}
                  />
                }
              />
              {sysProxy.mode === 'manual' ? (
                <ListRow
                  id="bypass"
                  label={t('settings.connection.bypass')}
                  items={sysProxy.bypass}
                  summary={t('settings.connection.addresses', { count: sysProxy.bypass.length })}
                  onSave={(list) => patchSysProxy({ bypass: list })}
                  dialog={{
                    title: t('settings.connection.bypassTitle'),
                    description: t('settings.connection.bypassHint'),
                    placeholder: t('settings.connection.bypassPlaceholder'),
                    extraActions: (list, setList) => (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setList(Array.from(new Set([...defaultBypass, ...list])))}
                      >
                        {t('settings.connection.addDefaultBypass')}
                      </Button>
                    )
                  }}
                />
              ) : (
                <Row
                  id="pac"
                  label={t('settings.connection.pac')}
                  control={
                    <Button size="sm" variant="outline" onClick={() => setPacOpen(true)}>
                      {t('settings.common.edit')}
                    </Button>
                  }
                />
              )}
              <Row
                id="sysproxy-host"
                label={t('settings.connection.proxyHost')}
                error={host.error}
                control={
                  <Input
                    aria-label={t('settings.connection.proxyHost')}
                    placeholder="127.0.0.1"
                    className="h-8 w-44 font-mono text-[13px]"
                    {...host.inputProps}
                  />
                }
              />
              <Row
                id="sysproxy-method"
                label={t('settings.connection.howToWrite')}
                control={
                  <Segmented
                    ariaLabel={t('settings.connection.howToWrite')}
                    value={sysProxy.settingMode}
                    onChange={(v) => patchSysProxy({ settingMode: v })}
                    options={[
                      { value: 'exec', label: t('settings.connection.byCommand') },
                      { value: 'service', label: t('settings.connection.byService') }
                    ]}
                  />
                }
                nestedOpen={sysProxy.settingMode === 'service'}
                nested={
                  <>
                    <SwitchRow
                      id="sysproxy-guard"
                      label={t('settings.connection.restoreIfChanged')}
                      checked={sysProxy.guard}
                      onChange={(v) => patchSysProxy({ guard: v })}
                    />
                    {platform === 'darwin' && (
                      <SwitchRow
                        id="only-active"
                        label={t('settings.connection.onlyActiveInterface')}
                        checked={onlyActiveDevice}
                        onChange={(v) => patchAppConfig({ onlyActiveDevice: v })}
                      />
                    )}
                  </>
                }
              />
              {platform === 'win32' && (
                <Row
                  id="uwp"
                  label={t('settings.connection.uwp')}
                  description={t('settings.connection.uwpHint')}
                  control={
                    <Button size="sm" variant="outline" onClick={() => openUWPTool()}>
                      {t('settings.connection.uwpOpen')}
                    </Button>
                  }
                />
              )}
            </SwitchRow>
          </ToggleCard>
        </div>
      </section>

      {pacOpen && (
        <PacEditorModal
          script={sysProxy.pacScript || defaultPacScript}
          onCancel={() => setPacOpen(false)}
          onConfirm={async (script: string) => {
            setPacOpen(false)
            await patchSysProxy({ pacScript: script })
          }}
        />
      )}
    </Section>
  )
}

export default ConnectionSection
