import React from 'react'
import dayjs from 'dayjs'
import { useTranslation } from 'react-i18next'
import { Button } from '@renderer/components/ui/button'
import { FilePenLine, FileText, RefreshCcw } from 'lucide-react'

interface Props {
  name: string
  // a short label after the name, e.g. the file format
  tag?: React.ReactNode
  // what the provider holds, shown before where it comes from
  facts: string[]
  // mihomo's vehicle type: HTTP, File or Inline
  vehicleType: string
  updatedAt?: string
  // a second line of details
  extra?: string
  updating: boolean
  onView: () => void
  onUpdate: () => void
}

// A rule or proxy provider: its name, then its details in one muted line
const ProviderItem: React.FC<Props> = (props) => {
  const { name, tag, facts, vehicleType, updatedAt, extra, updating, onView, onUpdate } = props
  const { t } = useTranslation()

  const source =
    vehicleType === 'HTTP'
      ? t('resources.updatedAgo', { time: dayjs(updatedAt).fromNow() })
      : vehicleType === 'File'
        ? t('resources.sourceFile')
        : vehicleType === 'Inline'
          ? t('resources.sourceInline')
          : vehicleType
  const viewLabel = vehicleType === 'File' ? t('resources.edit') : t('resources.view')

  return (
    <div className="flex w-full items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h4 className="text-md truncate" title={name}>
            {name}
          </h4>
          {tag}
        </div>
        <div className="text-xs text-muted-foreground tabular-nums truncate">
          {[...facts, source].filter(Boolean).join(' · ')}
        </div>
        {extra && (
          <div className="text-xs text-muted-foreground tabular-nums truncate">{extra}</div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          title={viewLabel}
          aria-label={viewLabel}
          size="icon-sm"
          variant="ghost"
          onClick={onView}
        >
          {vehicleType === 'File' ? (
            <FilePenLine className="text-lg" />
          ) : (
            <FileText className="text-lg" />
          )}
        </Button>
        <Button
          title={t('common.update')}
          aria-label={t('common.update')}
          size="icon-sm"
          variant="ghost"
          onClick={onUpdate}
        >
          <RefreshCcw className={`text-lg ${updating ? 'animate-spin' : ''}`} />
        </Button>
      </div>
    </div>
  )
}

export default ProviderItem
