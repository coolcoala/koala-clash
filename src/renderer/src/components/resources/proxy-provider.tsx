import {
  mihomoProxyProviders,
  mihomoUpdateProxyProviders,
  getRuntimeConfig
} from '@renderer/utils/ipc'
import { subscribeCoreStarted } from '@renderer/store/core-lifecycle-store'
import { useTranslation } from 'react-i18next'
import { Fragment, useEffect, useMemo, useState } from 'react'
import Viewer from './viewer'
import useSWR from 'swr'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import { Button } from '@renderer/components/ui/button'
import { Separator } from '@renderer/components/ui/separator'
import dayjs from 'dayjs'
import { calcTraffic } from '@renderer/utils/calc'
import { getHash } from '@renderer/utils/hash'
import ProviderItem from './provider-item'

const ProxyProvider: React.FC = () => {
  const { t, i18n } = useTranslation()
  const [showDetails, setShowDetails] = useState({
    show: false,
    path: '',
    type: '',
    title: '',
    privderType: ''
  })
  useEffect(() => {
    if (showDetails.title) {
      const fetchProviderPath = async (name: string): Promise<void> => {
        try {
          const providers = await getRuntimeConfig()
          const provider = providers?.['proxy-providers']?.[name] as ProxyProviderConfig
          if (provider) {
            setShowDetails((prev) => ({
              ...prev,
              show: true,
              path: provider.path || `proxies/${getHash(provider.url || '')}`
            }))
          }
        } catch {
          setShowDetails((prev) => ({ ...prev, path: '' }))
        }
      }
      fetchProviderPath(showDetails.title)
    }
  }, [showDetails.title])

  const { data, mutate } = useSWR('mihomoProxyProviders', mihomoProxyProviders, {
    errorRetryInterval: 200,
    errorRetryCount: 10
  })

  useEffect(() => {
    return subscribeCoreStarted(() => {
      mutate()
    })
  }, [mutate])

  const providers = useMemo(() => {
    if (!data) return []
    return Object.values(data.providers)
      .filter((provider) => provider.vehicleType !== 'Compatible')
      .sort((a, b) => {
        const order = { File: 1, Inline: 2, HTTP: 3 }
        return (order[a.vehicleType] || 4) - (order[b.vehicleType] || 4)
      })
  }, [data])
  const [updating, setUpdating] = useState(() => Array(providers.length).fill(false))

  const onUpdate = async (name: string, index: number): Promise<void> => {
    setUpdating((prev) => {
      prev[index] = true
      return [...prev]
    })
    try {
      await mihomoUpdateProxyProviders(name)
      mutate()
    } catch (e) {
      new Notification(t('resources.updateFailed', { name, error: String(e) }))
    } finally {
      setUpdating((prev) => {
        prev[index] = false
        return [...prev]
      })
    }
  }

  if (!providers.length) {
    return null
  }

  // The traffic and expiry the provider's subscription reports, if it does
  const describeSubscription = (provider: ControllerProxyProviderDetail): string | undefined => {
    const info = provider.subscriptionInfo
    if (!info) return undefined
    const used = calcTraffic(info.Upload + info.Download)
    return [
      info.Total > 0
        ? t('resources.trafficUsedOf', { used, total: calcTraffic(info.Total) })
        : t('resources.trafficUsed', { used }),
      info.Expire
        ? t('resources.expiresOn', { date: dayjs.unix(info.Expire).format('L') })
        : t('resources.noExpiry')
    ].join(' · ')
  }

  return (
    <SettingCard>
      {showDetails.show && (
        <Viewer
          path={showDetails.path}
          type={showDetails.type}
          title={showDetails.title}
          privderType={showDetails.privderType}
          onClose={() =>
            setShowDetails({ show: false, path: '', type: '', title: '', privderType: '' })
          }
        />
      )}
      <SettingItem title={t('resources.proxyProvider')} divider>
        <Button
          size="sm"
          onClick={() => {
            providers.forEach((provider, index) => {
              onUpdate(provider.name, index)
            })
          }}
        >
          {t('resources.updateAll')}
        </Button>
      </SettingItem>
      {providers.map((provider, index) => {
        const count = provider.proxies?.length || 0
        return (
          <Fragment key={provider.name}>
            <ProviderItem
              name={provider.name}
              facts={[
                t('resources.nodeCount', { count, formatted: count.toLocaleString(i18n.language) })
              ]}
              vehicleType={provider.vehicleType}
              updatedAt={provider.updatedAt}
              extra={describeSubscription(provider)}
              updating={!!updating[index]}
              onView={() => {
                setShowDetails({
                  show: false,
                  privderType: 'proxy-providers',
                  path: provider.name,
                  type: provider.vehicleType,
                  title: provider.name
                })
              }}
              onUpdate={() => onUpdate(provider.name, index)}
            />
            {index !== providers.length - 1 && <Separator className="my-2" />}
          </Fragment>
        )
      })}
    </SettingCard>
  )
}

export default ProxyProvider
