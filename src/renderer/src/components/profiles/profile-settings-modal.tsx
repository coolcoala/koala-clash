import React, { useRef, useState } from 'react'
import dayjs from 'dayjs'
import { useTranslation } from 'react-i18next'
import { Pencil } from 'lucide-react'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { Spinner } from '@renderer/components/ui/spinner'
import ConfirmModal from '@renderer/components/base/base-confirm'
import { cn } from '@renderer/lib/utils'
import { isHttpUrl } from '@renderer/utils/validate'
import UpdateIntervalSlider from './update-interval-slider'
import {
  Disclosure,
  DownloadOptions,
  FieldError,
  FieldLabel,
  SubscriptionUrlField
} from './profile-form'

interface Props {
  item: ProfileItem
  updateProfileItem: (item: ProfileItem) => Promise<void>
  // downloads the profile again, after its link was changed
  refreshProfile: (item: ProfileItem) => void
  onClose: () => void
}

function ProfileAvatar({ item }: { item: ProfileItem }): React.JSX.Element {
  const [broken, setBroken] = useState(false)
  if (item.logo && !broken) {
    return (
      <img
        src={item.logo}
        alt=""
        className="size-11 shrink-0 rounded-full object-cover"
        onError={() => setBroken(true)}
      />
    )
  }
  return (
    <div
      aria-hidden
      className="flex size-11 shrink-0 items-center justify-center rounded-full border border-stroke-power-on/50 bg-gradient-to-br from-gradient-start-power-on/40 to-gradient-end-power-on/40 text-lg font-semibold"
    >
      {(item.name.trim()[0] ?? '?').toUpperCase()}
    </div>
  )
}

// minutes between updates as the slider shows it, 0 for manual
const frequencyOf = (item: ProfileItem): number =>
  item.autoUpdate === false || !item.interval ? 0 : item.interval

const ProfileSettingsModal: React.FC<Props> = (props) => {
  const { t } = useTranslation()
  const { item, updateProfileItem, refreshProfile, onClose } = props
  const closeRef = useRef<HTMLButtonElement>(null)

  const remote = item.type === 'remote'
  // before providerInterval existed, `locked` marked an interval that came from the header
  const providerInterval = item.providerInterval ?? (item.locked ? item.interval : undefined)

  const [name, setName] = useState(item.name)
  const [url, setUrl] = useState(item.url ?? '')
  const [ua, setUa] = useState(item.ua ?? '')
  const [useProxy, setUseProxy] = useState(!!item.useProxy)
  const [frequency, setFrequency] = useState(() => frequencyOf(item))
  const [touched, setTouched] = useState({ name: false, url: false })
  const [saving, setSaving] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)

  const nameInvalid = !name.trim()
  const urlInvalid = remote && !isHttpUrl(url)
  const urlChanged = remote && url !== (item.url ?? '')
  const dirty =
    name !== item.name ||
    urlChanged ||
    ua.trim() !== (item.ua ?? '') ||
    useProxy !== !!item.useProxy ||
    frequency !== frequencyOf(item)

  const close = (): void => closeRef.current?.click()
  const requestClose = (): void => {
    if (dirty) setConfirmClose(true)
    else close()
  }
  const blockIfDirty = (e: Event): void => {
    if (!dirty) return
    e.preventDefault()
    setConfirmClose(true)
  }

  const onSave = async (): Promise<void> => {
    setTouched({ name: true, url: true })
    if (nameInvalid || urlInvalid) return
    const next: ProfileItem = { ...item, name: name.trim() }
    if (next.name !== item.name) next.customName = true
    if (remote) {
      next.url = url
      next.ua = ua.trim() || undefined
      next.useProxy = useProxy
      if (frequency !== frequencyOf(item)) {
        if (frequency === 0) {
          next.autoUpdate = false
        } else {
          next.autoUpdate = true
          next.interval = frequency
          // the provider's own value means following the provider again
          next.customInterval = frequency !== providerInterval || undefined
        }
      }
    }
    setSaving(true)
    try {
      await updateProfileItem(next)
      if (urlChanged) refreshProfile(next)
      close()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="flex max-h-[calc(100%-4rem)] w-120 flex-col sm:max-w-none"
        showCloseButton={false}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onEscapeKeyDown={blockIfDirty}
        onInteractOutside={blockIfDirty}
      >
        <DialogClose ref={closeRef} className="hidden" />
        <DialogTitle className="sr-only">{t('profile.editInfo')}</DialogTitle>

        <div className="-mx-6 flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pb-1 custom-scrollbar">
          {/* the provider's picture and the name, edited in place */}
          <div className="flex items-center gap-3">
            <ProfileAvatar item={{ ...item, name }} />
            <div className="min-w-0 flex-1">
              {/* the input takes the width of its text through an invisible copy in the same grid
                  cell, so the pencil stays right after the name */}
              <div className="group/name relative -ml-2.5 inline-grid max-w-full">
                <span
                  aria-hidden
                  className="invisible col-start-1 row-start-1 h-9 min-w-24 overflow-hidden border border-transparent pr-8 pl-2.5 text-lg font-semibold whitespace-pre"
                >
                  {name || ' '}
                </span>
                <Input
                  size={1}
                  aria-label={t('profile.name')}
                  aria-invalid={touched.name && nameInvalid}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => setTouched((s) => ({ ...s, name: true }))}
                  className={cn(
                    'col-start-1 row-start-1 h-9 border-transparent bg-transparent pr-8 pl-2.5 text-lg font-semibold shadow-none backdrop-blur-none md:text-lg',
                    'hover:border-stroke hover:bg-card/50 focus-visible:border-stroke focus-visible:bg-card/50'
                  )}
                />
                <Pencil className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground group-focus-within/name:opacity-0" />
              </div>
              <p className="text-[13px] text-muted-foreground">
                {remote
                  ? t('profile.updatedAt', { time: dayjs(item.updated).fromNow() })
                  : t('profile.localProfileLabel')}
              </p>
              {touched.name && nameInvalid && (
                <div className="mt-1 -ml-1">
                  <FieldError>{t('profile.nameRequired')}</FieldError>
                </div>
              )}
            </div>
          </div>

          {remote && (
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="profile-url">{t('profile.subscriptionAddress')}</FieldLabel>
              <SubscriptionUrlField
                id="profile-url"
                value={url}
                onChange={setUrl}
                onBlur={() => setTouched((st) => ({ ...st, url: true }))}
                invalid={touched.url && urlInvalid}
              />
              {touched.url && urlInvalid && <FieldError>{t('profile.invalidUrl')}</FieldError>}
            </div>
          )}

          {remote && (
            <UpdateIntervalSlider
              value={frequency}
              onChange={setFrequency}
              providerInterval={providerInterval}
              extra={item.interval}
              locked={item.intervalLocked}
            />
          )}

          {remote && (
            <Disclosure label={t('profile.advancedSettings')}>
              <div className="flex flex-col gap-4">
                <DownloadOptions
                  useProxy={useProxy}
                  onUseProxyChange={setUseProxy}
                  ua={ua}
                  onUaChange={setUa}
                />
              </div>
            </Disclosure>
          )}
        </div>

        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={requestClose}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            onClick={onSave}
            disabled={!dirty || saving || (touched.name && nameInvalid) || (touched.url && urlInvalid)}
          >
            <span className="relative inline-flex items-center justify-center">
              {saving && <Spinner className="absolute size-4" />}
              <span className={saving ? 'invisible' : undefined}>
                {urlChanged ? t('profile.saveAndUpdate') : t('common.save')}
              </span>
            </span>
          </Button>
        </DialogFooter>

        {confirmClose && (
          <ConfirmModal
            title={t('profile.confirmDiscardTitle')}
            description={t('profile.unsavedChanges')}
            onChange={(open) => !open && setConfirmClose(false)}
            buttons={[
              {
                key: 'keep',
                text: t('profile.keepEditing'),
                variant: 'ghost',
                onPress: () => setConfirmClose(false)
              },
              {
                key: 'discard',
                text: t('profile.discardChanges'),
                variant: 'destructive',
                onPress: () => {
                  setConfirmClose(false)
                  close()
                }
              }
            ]}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

export default ProfileSettingsModal
