import {
  mihomoRuleProviders,
  mihomoUpdateRuleProviders,
  getRuntimeConfig
} from '@renderer/utils/ipc'
import { subscribeCoreStarted } from '@renderer/store/core-lifecycle-store'
import { getHash } from '@renderer/utils/hash'
import Viewer from './viewer'
import { Fragment, useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import SettingCard from '../base/base-setting-card'
import SettingItem from '../base/base-setting-item'
import { Button } from '@renderer/components/ui/button'
import { Badge } from '@renderer/components/ui/badge'
import { Separator } from '@renderer/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { useTranslation } from 'react-i18next'
import ProviderItem from './provider-item'

// mihomo reports its own identifiers; unknown ones are shown as they are
const BEHAVIOR_LABELS: Record<string, string> = {
  Domain: 'resources.behaviorDomain',
  IPCIDR: 'resources.behaviorIPCIDR',
  Classical: 'resources.behaviorClassical'
}

const FORMATS: Record<string, { chip: string; label: string }> = {
  YamlRule: { chip: 'YAML', label: 'resources.formatYaml' },
  TextRule: { chip: 'TXT', label: 'resources.formatText' },
  MrsRule: { chip: 'MRS', label: 'resources.formatMrs' }
}

const RuleProvider: React.FC = () => {
  const { t, i18n } = useTranslation()
  const [showDetails, setShowDetails] = useState({
    show: false,
    path: '',
    type: '',
    title: '',
    format: '',
    privderType: '',
    behavior: ''
  })
  useEffect(() => {
    if (showDetails.title) {
      const fetchProviderPath = async (name: string): Promise<void> => {
        try {
          const providers = await getRuntimeConfig()
          const provider = providers['rule-providers']?.[name]
          if (provider) {
            setShowDetails((prev) => ({
              ...prev,
              show: true,
              path: provider?.path || `rules/${getHash(provider?.url)}`,
              behavior: provider?.behavior || 'domain'
            }))
          }
        } catch {
          setShowDetails((prev) => ({ ...prev, path: '', behavior: '' }))
        }
      }
      fetchProviderPath(showDetails.title)
    }
  }, [showDetails.title])

  const { data, mutate } = useSWR('mihomoRuleProviders', mihomoRuleProviders, {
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
    return Object.values(data.providers).sort((a, b) => {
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
      await mihomoUpdateRuleProviders(name)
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

  const renderFormat = (format: string): React.ReactNode => {
    // Inline providers have no file, so no format
    if (!format) return null
    const known = FORMATS[format]
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className="font-mono text-muted-foreground">
            {known?.chip ?? format}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>
          {t('resources.formatTooltip', { format: known ? t(known.label) : format })}
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <SettingCard>
      {showDetails.show && (
        <Viewer
          path={showDetails.path}
          type={showDetails.type}
          title={showDetails.title}
          format={showDetails.format}
          privderType={showDetails.privderType}
          behavior={showDetails.behavior}
          onClose={() =>
            setShowDetails({
              show: false,
              path: '',
              type: '',
              title: '',
              format: '',
              privderType: '',
              behavior: ''
            })
          }
        />
      )}
      <SettingItem title={t('resources.ruleProvider')} divider>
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
        const behavior = BEHAVIOR_LABELS[provider.behavior]
        return (
          <Fragment key={provider.name}>
            <ProviderItem
              name={provider.name}
              tag={renderFormat(provider.format)}
              facts={[
                behavior ? t(behavior) : provider.behavior,
                t('resources.ruleCount', {
                  count: provider.ruleCount,
                  formatted: provider.ruleCount.toLocaleString(i18n.language)
                })
              ]}
              vehicleType={provider.vehicleType}
              updatedAt={provider.updatedAt}
              updating={!!updating[index]}
              onView={() => {
                setShowDetails({
                  show: false,
                  privderType: 'rule-providers',
                  path: provider.name,
                  type: provider.vehicleType,
                  title: provider.name,
                  format: provider.format,
                  behavior: provider.behavior || 'domain'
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

export default RuleProvider
