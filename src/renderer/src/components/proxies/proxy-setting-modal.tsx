import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Button } from '@renderer/components/ui/button'
import { Switch } from '@renderer/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import React from 'react'
import SettingItem from '../base/base-setting-item'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useProfileConfig } from '@renderer/hooks/use-profile-config'
import { profilePingDisplay } from '@renderer/utils/ping-display'
import { t } from 'i18next'

interface Props {
  onClose: () => void
}

const ProxySettingModal: React.FC<Props> = (props) => {
  const { onClose } = props
  const { appConfig, patchAppConfig } = useAppConfig()
  const { profileConfig } = useProfileConfig()
  // The subscription decides the view while its header is set, so the setting is hidden then
  const pingDisplayFromProfile = profilePingDisplay(profileConfig) !== undefined

  const {
    proxyDisplayOrder = 'default',
    autoCloseConnection = true,
    expandProxyGroups = false,
    pingDisplay = 'ping'
  } = appConfig || {}

  return (
    <Dialog
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="flag-emoji sm:max-w-xl max-h-[calc(100vh-120px)] flex flex-col min-h-0"
        showCloseButton={false}
      >
        <DialogHeader className="pb-0">
          <DialogTitle>{t('pages.proxies.proxyGroupSettings')}</DialogTitle>
        </DialogHeader>
        <div className="py-2 flex flex-col gap-1 overflow-y-auto min-h-0">
          <SettingItem title={t('proxies.nodeSortMethod')} divider>
            <Tabs
              value={proxyDisplayOrder}
              onValueChange={async (value) => {
                await patchAppConfig({
                  proxyDisplayOrder: value as 'default' | 'delay' | 'name'
                })
              }}
            >
              <TabsList>
                <TabsTrigger value="default">{t('proxies.sortDefault')}</TabsTrigger>
                <TabsTrigger value="delay">{t('proxies.sortDelay')}</TabsTrigger>
                <TabsTrigger value="name">{t('proxies.sortName')}</TabsTrigger>
              </TabsList>
            </Tabs>
          </SettingItem>
          {!pingDisplayFromProfile && (
            <SettingItem title={t('proxies.pingDisplay')} divider>
              <Tabs
                value={pingDisplay}
                onValueChange={async (value) => {
                  await patchAppConfig({ pingDisplay: value as PingDisplay })
                }}
              >
                <TabsList>
                  <TabsTrigger value="ping">{t('proxies.pingDisplayNumber')}</TabsTrigger>
                  <TabsTrigger value="indicator">
                    <span aria-hidden className="size-2 rounded-full bg-success" />
                    {t('proxies.pingDisplayIndicator')}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </SettingItem>
          )}
          <SettingItem title={t('proxies.disconnectOnSwitch')} divider>
            <Switch
              checked={autoCloseConnection}
              onCheckedChange={(value) => {
                patchAppConfig({ autoCloseConnection: value })
              }}
            />
          </SettingItem>
          <SettingItem title={t('proxies.expandProxyGroups')}>
            <Switch
              checked={expandProxyGroups}
              onCheckedChange={(value) => {
                patchAppConfig({ expandProxyGroups: value })
              }}
            />
          </SettingItem>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button size="sm" variant="ghost">
              {t('common.close')}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ProxySettingModal
