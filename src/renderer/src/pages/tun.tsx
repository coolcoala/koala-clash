import { toast } from 'sonner'
import { Button } from '@renderer/components/ui/button'
import { Spinner } from '@renderer/components/ui/spinner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import BasePage from '@renderer/components/base/base-page'
import SettingCard from '@renderer/components/base/base-setting-card'
import SettingItem from '@renderer/components/base/base-setting-item'
import { restartCore, setupFirewall } from '@renderer/utils/ipc'
import { platform } from '@renderer/utils/init'
import React, { useState } from 'react'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useTranslation } from 'react-i18next'

// The TUN interface itself is configured by the profile; this page has the app's own settings for it
const Tun: React.FC = () => {
  const { t } = useTranslation()
  const { appConfig, patchAppConfig } = useAppConfig()
  const { autoSetDNSMode = 'exec' } = appConfig || {}
  const [loading, setLoading] = useState(false)

  return (
    <BasePage title={t('pages.tun.title')}>
      <SettingCard className="tun-settings">
        {platform === 'win32' && (
          <SettingItem title={t('pages.tun.resetFirewall')}>
            <Button
              size="sm"
              disabled={loading}
              onClick={async () => {
                setLoading(true)
                try {
                  await setupFirewall()
                  new Notification(t('pages.tun.firewallResetSuccess'))
                  await restartCore()
                } catch (e) {
                  toast.error(`${e}`)
                } finally {
                  setLoading(false)
                }
              }}
            >
              {loading && <Spinner className="mr-2 size-4" />}
              {t('pages.tun.resetFirewallButton')}
            </Button>
          </SettingItem>
        )}
        {platform === 'darwin' && (
          <SettingItem title={t('pages.tun.autoSetSystemDNS')}>
            <Select
              value={autoSetDNSMode}
              onValueChange={async (value) => {
                await patchAppConfig({ autoSetDNSMode: value as 'none' | 'exec' | 'service' })
              }}
            >
              <SelectTrigger size="sm" className="w-50">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="mr-5.5">
                <SelectItem value="none">{t('pages.tun.noAutoSet')}</SelectItem>
                <SelectItem value="exec">{t('pages.tun.execCommand')}</SelectItem>
                <SelectItem value="service">{t('pages.tun.serviceMode')}</SelectItem>
              </SelectContent>
            </Select>
          </SettingItem>
        )}
      </SettingCard>
    </BasePage>
  )
}

export default Tun
