import { toast } from 'sonner'
import { isDraftDirty, useRulesDraftStore } from '@renderer/store/rules-draft-store'
import { useTheme } from 'next-themes'
import React, { Suspense, useEffect, useRef, useState } from 'react'
import { NavigateFunction, useLocation, useNavigate, useRoutes } from 'react-router-dom'
import './i18n'
import { useTranslation } from 'react-i18next'
import routes from '@renderer/routes'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import {
  applyTheme,
  checkUpdate,
  declineElevation,
  needsFirstRunAdmin,
  onIpc,
  restartAsAdmin,
  setNativeTheme
} from '@renderer/utils/ipc'
import { platform } from '@renderer/utils/init'
import useSWR from 'swr'
import ConfirmModal from '@renderer/components/base/base-confirm'
import { SidebarProvider } from '@renderer/components/ui/sidebar'
import AppSidebar from '@renderer/components/app-sidebar'
import UpdateBanner from '@renderer/components/updater/update-banner'
import HwidLimitAlert from '@renderer/components/profiles/hwid-limit-alert'
import CoreErrorAlert from '@renderer/components/mihomo/core-error-alert'
import WindowControls from '@renderer/components/window-controls'
import mapDark from '@renderer/assets/map-dark.webp'
import mapLight from '@renderer/assets/map-light.webp'
import mapDarkSoft from '@renderer/assets/map-dark-soft.webp'
import mapLightSoft from '@renderer/assets/map-light-soft.webp'
import { attachConnectionsStore } from '@renderer/store/connections-store'
import { attachTrafficStore } from '@renderer/store/traffic-store'
import { attachLogsStore } from '@renderer/store/logs-store'
import { attachUpdaterStore, useUpdaterStore } from '@renderer/store/updater-store'
import { attachCoreLifecycleStore } from '@renderer/store/core-lifecycle-store'

let navigate: NavigateFunction

const App: React.FC = () => {
  const { t } = useTranslation()
  const { appConfig } = useAppConfig()
  const { appTheme = 'system', customTheme, autoCheckUpdate } = appConfig || {}
  const { setTheme, systemTheme, resolvedTheme } = useTheme()
  navigate = useNavigate()
  const location = useLocation()
  const isHome = location.pathname === '/' || location.pathname.includes('/home')
  // The soft map is prefiltered so secondary pages don't blur a window-sized surface.
  const mapBg =
    resolvedTheme === 'dark' ? (isHome ? mapDark : mapDarkSoft) : isHome ? mapLight : mapLightSoft
  const page = useRoutes(routes)
  useSWR(
    autoCheckUpdate ? ['checkUpdate'] : undefined,
    autoCheckUpdate ? checkUpdate : (): undefined => {},
    {
      refreshInterval: 1000 * 60 * 10,
      // A network request; the interval above is often enough, every window focus is not
      revalidateOnFocus: false,
      // The check in Settings finds releases too, so the banner reads the store
      onSuccess: (found) => {
        if (found) useUpdaterStore.getState().showUpdate(found)
      }
    }
  )
  const latestUpdate = useUpdaterStore((s) => s.latest)

  useEffect(() => {
    const detachConnections = attachConnectionsStore()
    const detachTraffic = attachTrafficStore()
    const detachLogs = attachLogsStore()
    const detachUpdater = attachUpdaterStore()
    const detachCoreLifecycle = attachCoreLifecycleStore()
    return (): void => {
      detachConnections()
      detachTraffic()
      detachLogs()
      detachUpdater()
      detachCoreLifecycle()
    }
  }, [])

  useEffect(() => {
    const tourShown = window.localStorage.getItem('tourShown')
    if (!tourShown) {
      import('@renderer/utils/driver').then(({ startTour }) => {
        startTour(navigate, {
          onMainGuideCompleted: (): void => {
            window.localStorage.setItem('tourShown', 'true')
          }
        })
      })
    }
  }, [])

  // Before the config arrives these would apply the defaults: a saved theme flipped to the system
  // one and back, and the theme CSS was inserted twice on every start
  const configLoaded = appConfig !== undefined

  useEffect(() => {
    if (!configLoaded) return
    setNativeTheme(appTheme)
    setTheme(appTheme)
  }, [configLoaded, appTheme, systemTheme, setTheme])

  useEffect(() => {
    if (!configLoaded) return
    applyTheme(customTheme || 'default.css')
  }, [configLoaded, customTheme])

  const [showQuitConfirm, setShowQuitConfirm] = useState(false)
  const [showProfileInstallConfirm, setShowProfileInstallConfirm] = useState(false)
  const [showAdminRequired, setShowAdminRequired] = useState(false)
  const adminRestartRequestedRef = useRef(false)
  const profileInstallConfirmedRef = useRef(false)
  const [profileInstallData, setProfileInstallData] = useState<{
    url: string
    name?: string | null
  }>()

  useEffect(() => {
    const handleShowQuitConfirm = (): void => {
      setShowQuitConfirm(true)
    }
    const handleShowProfileInstallConfirm = (data: { url: string; name?: string | null }): void => {
      profileInstallConfirmedRef.current = false
      setProfileInstallData(data)
      setShowProfileInstallConfirm(true)
    }

    const handleShowError = (title: string, message: string): void => {
      toast.error(title, { description: message })
    }

    const handleNeedsAdminSetup = (): void => {
      setShowAdminRequired(true)
    }

    const detach = [
      onIpc('can-suspend', () => {
        const busy =
          isDraftDirty(useRulesDraftStore.getState().draft) ||
          useUpdaterStore.getState().downloading ||
          !!document.querySelector(
            '[role="dialog"], [role="alertdialog"], input:focus, textarea:focus, [contenteditable="true"]:focus'
          )
        window.electron.ipcRenderer.send('can-suspend-result', !busy)
      }),
      onIpc('show-quit-confirm', handleShowQuitConfirm),
      onIpc('show-profile-install-confirm', handleShowProfileInstallConfirm),
      onIpc('showError', handleShowError),
      onIpc('needs-admin-setup', handleNeedsAdminSetup)
    ]

    if (platform === 'win32') {
      needsFirstRunAdmin().then((needs) => {
        if (needs) setShowAdminRequired(true)
      })
    }

    return () => detach.forEach((unsubscribe) => unsubscribe())
  }, [])

  const handleQuitConfirm = (confirmed: boolean): void => {
    setShowQuitConfirm(false)
    window.electron.ipcRenderer.send('quit-confirm-result', confirmed)
  }

  const handleProfileInstallConfirm = (confirmed: boolean): void => {
    setShowProfileInstallConfirm(false)
    window.electron.ipcRenderer.send('profile-install-confirm-result', confirmed)
  }

  return (
    <SidebarProvider
      defaultOpen={false}
      className="relative w-full h-screen overflow-hidden bg-center bg-cover"
      style={{
        backgroundColor: resolvedTheme === 'dark' ? '#080F16' : '#C5D4F1',
        backgroundImage: `url("${mapBg}")`
      }}
    >
      {showQuitConfirm && (
        <ConfirmModal
          title={t('modal.confirmQuit')}
          description={
            <div>
              <p className="text-sm text-muted-foreground mt-2">{t('modal.quitWarning')}</p>
              <p className="text-sm text-muted-foreground mt-1">
                {t('modal.quickQuitHint', { keys: platform === 'darwin' ? '⌘Q' : 'Ctrl+Q' })}
              </p>
            </div>
          }
          confirmText={t('common.quit')}
          cancelText={t('common.cancel')}
          onChange={(open) => {
            if (!open) {
              handleQuitConfirm(false)
            }
          }}
          onConfirm={() => handleQuitConfirm(true)}
        />
      )}
      {showProfileInstallConfirm && profileInstallData && (
        <ConfirmModal
          title={t('modal.confirmImportProfile')}
          description={
            <div className="max-w-md">
              <p className="text-sm text-foreground mb-2">
                {t('modal.nameLabel', { name: profileInstallData.name || t('common.unnamed') })}
              </p>
              <p className="text-sm text-foreground mb-2 truncate">
                {t('modal.linkLabel', { url: profileInstallData.url })}
              </p>
              <p className="text-sm text-warning mt-2 text-balance">
                {t('modal.ensureTrustedSource')}
              </p>
            </div>
          }
          confirmText={t('common.import')}
          cancelText={t('common.cancel')}
          onChange={(open) => {
            if (!open) {
              handleProfileInstallConfirm(profileInstallConfirmedRef.current)
              profileInstallConfirmedRef.current = false
            }
          }}
          onConfirm={() => {
            profileInstallConfirmedRef.current = true
          }}
          className="min-w-lg guide-profile-install-modal"
        />
      )}
      {showAdminRequired && (
        <ConfirmModal
          title={t('modal.adminRequired')}
          description={
            <div>
              <p className="text-sm">{t('modal.adminRequiredDesc')}</p>
            </div>
          }
          confirmText={t('modal.restartAsAdmin')}
          cancelText={t('modal.continueWithoutAdmin')}
          onChange={(open) => {
            if (!open) {
              setShowAdminRequired(false)
              // Dismissing the dialog means the user declines: remember it so the app stops
              // asking on every launch and falls back to system proxy only.
              if (!adminRestartRequestedRef.current) {
                declineElevation().catch(() => {})
              }
              adminRestartRequestedRef.current = false
            }
          }}
          onConfirm={async () => {
            adminRestartRequestedRef.current = true
            await restartAsAdmin()
          }}
          className="guide-admin-required-modal"
        />
      )}
      <HwidLimitAlert />
      <CoreErrorAlert />
      {platform === 'darwin' && (
        <div className="fixed top-0.5 -left-1 h-14.25 flex items-center pl-3 z-100 app-drag">
          <WindowControls />
        </div>
      )}
      <AppSidebar />
      {latestUpdate && <UpdateBanner latest={latestUpdate} />}
      <div className="relative z-10 main grow h-full overflow-y-auto">
        <Suspense fallback={null}>{page}</Suspense>
      </div>
    </SidebarProvider>
  )
}

export default App
