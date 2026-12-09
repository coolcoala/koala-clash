import React, { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Button } from '@renderer/components/ui/button'
import { Switch } from '@renderer/components/ui/switch'
import { BaseEditor } from '../base/base-editor-lazy'
import {
  getProfileBaseStr,
  getProfileStr,
  isProfileEdited,
  resetProfileEdits,
  setProfileStr
} from '@renderer/utils/ipc'
import ConfirmModal from '../base/base-confirm'
import { useTranslation } from 'react-i18next'

interface Props {
  id: string
  // the provider does not let the edits survive updates
  discardEdits?: boolean
  onClose: () => void
}

const EditFileModal: React.FC<Props> = (props) => {
  const { t } = useTranslation()
  const { id, discardEdits, onClose } = props
  const [currData, setCurrData] = useState('')
  const [originalData, setOriginalData] = useState('')
  // The subscription as downloaded, which the user's saved edits are measured against
  const [baseData, setBaseData] = useState<string | null>(null)
  const [edited, setEdited] = useState(false)
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false)
  const [isDiff, setIsDiff] = useState(false)
  const [sideBySide, setSideBySide] = useState(false)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const dialogCloseRef = useRef<HTMLButtonElement>(null)
  const forceCloseRef = useRef(false)

  const isModified = currData !== originalData

  const closeWithAnimation = (): void => {
    dialogCloseRef.current?.click()
  }

  const discardAndClose = (): void => {
    forceCloseRef.current = true
    setIsConfirmOpen(false)
    closeWithAnimation()
  }

  const getContent = async (): Promise<void> => {
    const [data, base, hasEdits] = await Promise.all([
      getProfileStr(id),
      getProfileBaseStr(id),
      isProfileEdited(id)
    ])
    setCurrData(data)
    setOriginalData(data)
    setBaseData(base)
    setEdited(hasEdits)
  }

  useEffect(() => {
    getContent()
  }, [])

  return (
    <Dialog
      open={true}
      onOpenChange={(open) => {
        if (!open) {
          if (forceCloseRef.current) {
            forceCloseRef.current = false
            onClose()
            return
          }

          if (isModified) {
            setIsConfirmOpen(true)
            return
          }

          onClose()
        }
      }}
    >
      {isConfirmOpen && (
        <ConfirmModal
          title={t('profile.confirmDiscardTitle')}
          description={t('profile.unsavedChanges')}
          confirmText={t('profile.discardChanges')}
          cancelText={t('profile.keepEditing')}
          onChange={setIsConfirmOpen}
          onConfirm={discardAndClose}
        />
      )}
      {isResetConfirmOpen && (
        <ConfirmModal
          title={t('profile.resetEditsTitle')}
          description={t('profile.resetEditsDescription')}
          confirmText={t('profile.resetEdits')}
          onChange={setIsResetConfirmOpen}
          onConfirm={async () => {
            try {
              await resetProfileEdits(id)
              await getContent()
            } catch (e) {
              toast.error(`${e}`)
            }
          }}
        />
      )}
      <DialogClose asChild>
        <button ref={dialogCloseRef} type="button" className="hidden" tabIndex={-1} />
      </DialogClose>
      <DialogContent
        className="h-[calc(100%-111px)] w-[calc(100%-100px)] max-w-none sm:max-w-none flex flex-col"
        showCloseButton={false}
      >
        <DialogHeader className="app-drag pb-0">
          <DialogTitle>{t('profile.editSubscription')}</DialogTitle>
          {discardEdits && (
            <DialogDescription>{t('profile.editsDiscardedOnUpdate')}</DialogDescription>
          )}
        </DialogHeader>
        <div className="flex-1 min-h-0">
          <BaseEditor
            language="yaml"
            value={currData}
            originalValue={isDiff ? (baseData ?? originalData) : undefined}
            onChange={(value) => setCurrData(value)}
            diffRenderSideBySide={sideBySide}
          />
        </div>
        <DialogFooter className="pt-0 flex justify-between sm:justify-between">
          <div className="flex items-center space-x-4">
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={isDiff}
                onCheckedChange={(checked) => {
                  setIsDiff(checked)
                  if (!checked) setSideBySide(false)
                }}
              />
              {baseData !== null ? t('profile.compareWithSubscription') : t('profile.showChanges')}
            </label>
            {isDiff && (
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={sideBySide} onCheckedChange={setSideBySide} />
                {t('sider.sideBySide')}
              </label>
            )}
          </div>
          <div className="flex gap-2">
            {edited && (
              <Button size="sm" variant="ghost" onClick={() => setIsResetConfirmOpen(true)}>
                {t('profile.resetEdits')}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (isModified) {
                  setIsConfirmOpen(true)
                  return
                }
                forceCloseRef.current = true
                closeWithAnimation()
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                try {
                  await setProfileStr(id, currData)
                } catch (e) {
                  toast.error(`${e}`)
                  return
                }
                setOriginalData(currData)
                forceCloseRef.current = true
                closeWithAnimation()
              }}
            >
              {t('common.save')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default EditFileModal
