import React, { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Trans, useTranslation } from 'react-i18next'
import { ClipboardPaste, FilePlus2, FileText, FileUp, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { Spinner } from '@renderer/components/ui/spinner'
import { calcTraffic } from '@renderer/utils/calc'
import { getFilePath, readTextFile } from '@renderer/utils/ipc'
import { isHttpUrl } from '@renderer/utils/validate'
import {
  Disclosure,
  DownloadOptions,
  FieldError,
  FieldLabel,
  SubscriptionUrlField
} from './profile-form'

// Adds a new profile; an existing one is changed in ProfileSettingsModal
interface Props {
  item: ProfileItem
  // rejects with the error text, which the dialog shows under the link
  addProfile: (item: Partial<ProfileItem>) => Promise<void>
  onClose: () => void
}

type Source =
  | { kind: 'link' }
  | { kind: 'file'; fileName: string; content: string }
  | { kind: 'empty' }

const EMPTY_PROFILE = 'proxies: []\nproxy-groups: []\nrules: []'

// A chosen file takes the place of the link field; the cross brings the link back
function SourceChip(props: {
  icon: React.ReactNode
  title: string
  meta?: string
  clearLabel: string
  onClear: () => void
  disabled?: boolean
}): React.JSX.Element {
  return (
    <div className="flex h-11 items-center gap-2.5 rounded-xl border border-stroke bg-card/50 pr-1.5 pl-3">
      <span className="text-muted-foreground [&_svg]:size-4">{props.icon}</span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium" title={props.title}>
        {props.title}
      </span>
      {props.meta && <span className="text-xs text-muted-foreground">{props.meta}</span>}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={props.clearLabel}
        disabled={props.disabled}
        onClick={props.onClear}
      >
        <X />
      </Button>
    </div>
  )
}

const ImportProfileModal: React.FC<Props> = (props) => {
  const { t } = useTranslation()
  const { item, addProfile, onClose } = props
  const closeRef = useRef<HTMLButtonElement>(null)

  const [source, setSource] = useState<Source>({ kind: 'link' })
  const [url, setUrl] = useState(item.url ?? '')
  const [touched, setTouched] = useState(false)
  const [name, setName] = useState('')
  const [emptyName, setEmptyName] = useState(() => t('profile.blankSubscription'))
  const [useProxy, setUseProxy] = useState(!!item.useProxy)
  const [ua, setUa] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [clipboardLink, setClipboardLink] = useState<string | null>(null)

  // A link already in the clipboard is offered with its host: one click, and it is clear what goes
  // in. Read again when the window comes back, after the link was copied in the browser.
  useEffect(() => {
    const check = async (): Promise<void> => {
      try {
        const text = (await navigator.clipboard.readText()).trim()
        setClipboardLink(isHttpUrl(text) ? text : null)
      } catch {
        setClipboardLink(null)
      }
    }
    check()
    window.addEventListener('focus', check)
    return (): void => window.removeEventListener('focus', check)
  }, [])

  const urlInvalid = touched && !!url && !isHttpUrl(url)
  const ready =
    source.kind === 'link' ? isHttpUrl(url) : source.kind === 'file' || !!emptyName.trim()
  const showClipboard = source.kind === 'link' && !url && !!clipboardLink && !busy

  const changeUrl = (value: string): void => {
    setUrl(value)
    setError(null)
  }

  const submit = async (): Promise<void> => {
    if (busy) return
    let next: Partial<ProfileItem>
    if (source.kind === 'link') {
      setTouched(true)
      if (!isHttpUrl(url)) return
      next = {
        ...item,
        type: 'remote',
        url,
        name: name.trim(),
        // a name typed here wins over the one the subscription sends
        customName: name.trim() ? true : undefined,
        useProxy,
        ua: ua.trim() || undefined
      }
    } else if (source.kind === 'file') {
      next = {
        ...item,
        type: 'local',
        url: undefined,
        file: source.content,
        name: source.fileName.replace(/\.ya?ml$/i, '')
      }
    } else {
      next = {
        ...item,
        type: 'local',
        url: undefined,
        file: EMPTY_PROFILE,
        name: emptyName.trim() || t('profile.blankSubscription')
      }
    }
    setBusy(true)
    setError(null)
    try {
      await addProfile(next)
      closeRef.current?.click()
    } catch (e) {
      setError(`${e}`)
    } finally {
      setBusy(false)
    }
  }

  const selectFile = async (): Promise<void> => {
    try {
      const files = await getFilePath(['yml', 'yaml'])
      if (!files?.length) return
      const content = await readTextFile(files[0])
      const fileName = files[0].split('/').pop()?.split('\\').pop() || ''
      setSource({ kind: 'file', fileName, content })
      setError(null)
    } catch (e) {
      toast.error(`${e}`)
    }
  }

  // a download in progress keeps the dialog open: its result is shown here
  const blockWhileBusy = (e: Event): void => {
    if (busy) e.preventDefault()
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
        onEscapeKeyDown={blockWhileBusy}
        onInteractOutside={blockWhileBusy}
      >
        <DialogClose ref={closeRef} className="hidden" />
        <DialogHeader className="app-drag">
          <DialogTitle>{t('profile.importRemoteConfig')}</DialogTitle>
        </DialogHeader>

        <div className="-mx-6 flex min-h-0 flex-col gap-4 overflow-y-auto px-6 pb-1 custom-scrollbar">
          {source.kind === 'link' && (
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="import-url">{t('profile.subscriptionAddress')}</FieldLabel>
              <SubscriptionUrlField
                id="import-url"
                guide
                autoFocus
                value={url}
                onChange={changeUrl}
                onBlur={() => setTouched(true)}
                onSubmit={submit}
                invalid={urlInvalid || !!error}
                disabled={busy}
              />
              <AnimatePresence initial={false}>
                {showClipboard && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                    className="overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        changeUrl(clipboardLink!)
                        setTouched(true)
                      }}
                      className="mt-0.5 flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-stroke-power-on/40 bg-gradient-to-br from-gradient-start-power-on/10 to-gradient-end-power-on/10 px-2.5 py-1 text-xs transition-colors hover:from-gradient-start-power-on/20 hover:to-gradient-end-power-on/20"
                    >
                      <ClipboardPaste className="size-3.5 shrink-0" />
                      <span className="truncate">
                        <Trans
                          i18nKey="profile.pasteLink"
                          values={{ host: new URL(clipboardLink!).host }}
                          components={{ host: <span className="font-mono" /> }}
                        />
                      </span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
              {busy && (
                <p role="status" className="px-1 text-xs text-muted-foreground">
                  {t('profile.downloading')}
                </p>
              )}
              <FieldError>{urlInvalid ? t('profile.invalidUrl') : error}</FieldError>
            </div>
          )}

          {source.kind === 'file' && (
            <div className="flex flex-col gap-1.5">
              <FieldLabel>{t('profile.configFile')}</FieldLabel>
              <SourceChip
                icon={<FileText />}
                title={source.fileName}
                meta={calcTraffic(new Blob([source.content]).size)}
                clearLabel={t('profile.clearSource')}
                disabled={busy}
                onClear={() => setSource({ kind: 'link' })}
              />
              <FieldError>{error}</FieldError>
            </div>
          )}

          {source.kind === 'empty' && (
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="import-empty-name">{t('profile.name')}</FieldLabel>
              <div className="flex gap-2">
                <Input
                  id="import-empty-name"
                  className="h-9"
                  value={emptyName}
                  disabled={busy}
                  onChange={(e) => setEmptyName(e.target.value)}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t('profile.clearSource')}
                  disabled={busy}
                  onClick={() => setSource({ kind: 'link' })}
                >
                  <X />
                </Button>
              </div>
              <FieldError>{error}</FieldError>
            </div>
          )}

          {source.kind === 'link' && (
            <>
              <div
                aria-hidden
                className="flex items-center gap-3 px-1 text-xs text-muted-foreground"
              >
                <span className="h-px flex-1 bg-border" />
                {t('profile.or')}
                <span className="h-px flex-1 bg-border" />
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  disabled={busy}
                  onClick={selectFile}
                >
                  <FileUp />
                  {t('profile.selectFile')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  disabled={busy}
                  onClick={() => {
                    setSource({ kind: 'empty' })
                    setError(null)
                  }}
                >
                  <FilePlus2 />
                  {t('profile.blankSubscription')}
                </Button>
              </div>
              {/* only what the download itself needs; the interval is set later in the profile
                  settings, where the provider's suggestion is known */}
              <Disclosure label={t('profile.advancedSettings')}>
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <FieldLabel htmlFor="import-name">{t('profile.name')}</FieldLabel>
                    <Input
                      id="import-name"
                      className="h-9"
                      placeholder={t('profile.namePlaceholder')}
                      value={name}
                      disabled={busy}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <DownloadOptions
                    useProxy={useProxy}
                    onUseProxyChange={setUseProxy}
                    ua={ua}
                    onUaChange={setUa}
                  />
                </div>
              </Disclosure>
            </>
          )}
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button size="sm" variant="ghost" disabled={busy}>
              {t('common.cancel')}
            </Button>
          </DialogClose>
          <Button
            size="sm"
            onClick={submit}
            disabled={!ready || busy}
            data-guide="profile-import-submit"
          >
            <span className="relative inline-flex items-center justify-center">
              {busy && <Spinner className="absolute size-4" />}
              <span className={busy ? 'invisible' : undefined}>{t('common.import')}</span>
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ImportProfileModal
