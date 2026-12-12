import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import ReactMarkdown from 'react-markdown'
import { ExternalLink, X } from 'lucide-react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@renderer/components/ui/button'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger
} from '@renderer/components/ui/popover'
import { Progress } from '@renderer/components/ui/progress'
import { Spinner } from '@renderer/components/ui/spinner'
import { cn } from '@renderer/lib/utils'
import { useUpdaterStore, type UpdaterStatus } from '@renderer/store/updater-store'
import { platform } from '@renderer/utils/init'
import { cancelUpdate, downloadAndInstallUpdate } from '@renderer/utils/ipc'

interface Props {
  latest: AppVersion
}

const noDragStyle = { WebkitAppRegion: 'no-drag' } as React.CSSProperties

// The app installs its own update only where main has a package for it (Windows and macOS);
// elsewhere, as on Linux, the release page is the action
const selfUpdates = platform === 'win32' || platform === 'darwin'

// One spring for the banner's size and its contents; a failed update shakes it once
const spring = { type: 'spring', bounce: 0.2, duration: 0.45 } as const
const shake = [0, -6, 6, -4, 4, 0]

// The new label comes from below when the notes open and from above when they close
const roll = {
  enter: (direction: number) => ({ y: direction * 10, opacity: 0 }),
  center: { y: 0, opacity: 1 },
  exit: (direction: number) => ({ y: direction * -10, opacity: 0 })
}

// The button keeps the width of its longest label, so the banner stays put when the label
// changes; the labels share one grid cell and roll over each other
const RollingLabel: React.FC<{ labels: string[]; label: string; direction: number }> = ({
  labels,
  label,
  direction
}) => (
  <span className="grid justify-items-center">
    {labels.map((l) => (
      <span key={l} aria-hidden className="invisible col-start-1 row-start-1">
        {l}
      </span>
    ))}
    <AnimatePresence initial={false} custom={direction}>
      <motion.span
        key={label}
        custom={direction}
        variants={roll}
        initial="enter"
        animate="center"
        exit="exit"
        className="col-start-1 row-start-1"
      >
        {label}
      </motion.span>
    </AnimatePresence>
  </span>
)

// A sheen runs over the bar while the download goes on (CSS, so the compositor draws it)
const DownloadBar: React.FC<{ value: number; label: string }> = ({ value, label }) => (
  <div className="relative w-28 overflow-hidden rounded-full">
    <Progress value={value} aria-label={label} />
    <span
      aria-hidden
      className="absolute inset-y-0 left-0 w-1/2 animate-[update-sheen_1.6s_ease-in-out_infinite] bg-linear-to-r from-transparent via-primary-foreground/45 to-transparent motion-reduce:hidden"
    />
  </div>
)

type Phase = 'ready' | 'downloading' | 'checking' | 'installing' | 'failed'

// main reports the download with its progress, then the checked file as downloading: false and
// progress 100 while the installer starts; starting covers the moment before the first report
const phaseOf = (status: UpdaterStatus, starting: boolean): Phase => {
  if (status.error) return 'failed'
  if (status.downloading) return status.progress >= 100 ? 'checking' : 'downloading'
  if (status.progress >= 100) return 'installing'
  return starting ? 'downloading' : 'ready'
}

const isClipped = (el: HTMLElement): boolean => el.scrollTop + el.clientHeight < el.scrollHeight - 1

// The notes start with the version heading, which the banner already says
const stripHeading = (md: string): string => md.replace(/^#{1,6}\s.*\n+/, '')

const ReleaseNotes: React.FC<{ changelog: string }> = ({ changelog }) => {
  const ref = useRef<HTMLDivElement>(null)
  // a long list fades at the bottom edge until it is scrolled to the end
  const [clipped, setClipped] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(() => setClipped(isClipped(el)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      onScroll={(e) => setClipped(isClipped(e.currentTarget))}
      className={cn(
        '-mx-4 max-h-56 overflow-y-auto px-4 text-sm leading-6 text-foreground select-text custom-scrollbar',
        clipped && 'mask-b-from-[calc(100%-2rem)]'
      )}
    >
      <ReactMarkdown
        components={{
          ul: ({ children }) => (
            <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
              {children}
            </ul>
          ),
          p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
          h3: ({ children }) => <h3 className="mt-3 mb-1 font-medium first:mt-0">{children}</h3>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-primary hover:underline"
            >
              {children}
            </a>
          ),
          code: ({ children }) => (
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{children}</code>
          )
        }}
      >
        {stripHeading(changelog)}
      </ReactMarkdown>
    </div>
  )
}

const UpdateBanner: React.FC<Props> = ({ latest }) => {
  const { t } = useTranslation()
  const status = useUpdaterStore(
    useShallow((s) => ({ downloading: s.downloading, progress: s.progress, error: s.error }))
  )
  const notesOpen = useUpdaterStore((s) => s.notesOpen)
  const setNotesOpen = useUpdaterStore((s) => s.setNotesOpen)
  const resetStatus = useUpdaterStore((s) => s.reset)
  const [starting, setStarting] = useState(false)
  const cancelledRef = useRef(false)
  const phase = phaseOf(status, starting)
  const idle = phase === 'ready' || phase === 'failed'

  const openRelease = (): void => {
    window.open(`https://github.com/coolcoala/koala-clash/releases/tag/${latest.version}`)
  }

  const startUpdate = async (): Promise<void> => {
    setNotesOpen(false)
    resetStatus()
    cancelledRef.current = false
    setStarting(true)
    try {
      await downloadAndInstallUpdate(latest.version)
    } catch {
      // main has already sent the reason as the status error; the notes open to show it
      setNotesOpen(true)
    } finally {
      setStarting(false)
    }
    // a cancelled download comes back as an error status too; the user knows, so it is cleared
    if (cancelledRef.current) resetStatus()
  }

  const cancelDownload = async (): Promise<void> => {
    cancelledRef.current = true
    try {
      await cancelUpdate()
    } catch {
      // the download may already be over
    }
  }

  return createPortal(
    <MotionConfig reducedMotion="user" transition={spring}>
      <div className="pointer-events-none fixed top-2.5 right-0 left-12 z-50 flex justify-center">
        <Popover open={notesOpen && idle} onOpenChange={setNotesOpen}>
          <PopoverAnchor asChild>
            {/* the banner resizes to each state by transform (layout), and its contents trade
              places like a ticker: the old line leaves upwards, the new one comes from below */}
            <motion.div
              layout
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0, x: phase === 'failed' ? shake : 0 }}
              transition={{ ...spring, x: { type: 'tween', duration: 0.4, ease: 'easeInOut' } }}
              // radius in style: Motion corrects it for the scale of a layout animation
              style={{ ...noDragStyle, borderRadius: 16 }}
              className="pointer-events-auto relative flex min-h-10 items-center overflow-hidden border border-stroke bg-card/50 py-1.5 pr-2 pl-5 shadow-lg backdrop-blur-xl"
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={phase}
                  layout="position"
                  initial={{ opacity: 0, y: 14 }}
                  // the new line shows once the banner has nearly grown to it, the old one
                  // fades fast, so neither shows past the edge while the banner resizes
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { ...spring, opacity: { duration: 0.2, delay: 0.12 } }
                  }}
                  exit={{
                    opacity: 0,
                    y: -14,
                    transition: { ...spring, opacity: { duration: 0.12 } }
                  }}
                  className="flex items-center gap-3"
                >
                  {idle && (
                    <>
                      {phase === 'failed' ? (
                        <span
                          role="alert"
                          className="text-sm font-medium whitespace-nowrap text-destructive"
                        >
                          {t('updater.failed')}
                        </span>
                      ) : (
                        <span className="text-sm font-medium whitespace-nowrap text-foreground tabular-nums">
                          {t('updater.versionReady', { version: latest.version })}
                        </span>
                      )}
                      <PopoverTrigger asChild>
                        <Button
                          size="sm"
                          className="h-7 overflow-hidden rounded-full px-4 text-xs font-semibold"
                        >
                          <RollingLabel
                            labels={[
                              t('updater.whatsNew'),
                              t('updater.details'),
                              t('updater.hide')
                            ]}
                            label={
                              notesOpen
                                ? t('updater.hide')
                                : phase === 'failed'
                                  ? t('updater.details')
                                  : t('updater.whatsNew')
                            }
                            direction={notesOpen ? 1 : -1}
                          />
                        </Button>
                      </PopoverTrigger>
                    </>
                  )}
                  {phase === 'downloading' && (
                    <>
                      <span className="text-sm font-medium whitespace-nowrap text-foreground tabular-nums">
                        {t('updater.downloading', { progress: status.progress })}
                      </span>
                      <DownloadBar value={status.progress} label={t('updater.downloadLabel')} />
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="size-7 rounded-full"
                        aria-label={t('updater.cancelDownload')}
                        title={t('updater.cancelDownload')}
                        onClick={cancelDownload}
                      >
                        <X />
                      </Button>
                    </>
                  )}
                  {(phase === 'checking' || phase === 'installing') && (
                    <span className="flex h-7 items-center gap-2 pr-3 text-sm font-medium whitespace-nowrap text-foreground">
                      <Spinner />
                      {phase === 'checking' ? t('updater.checking') : t('updater.installing')}
                    </span>
                  )}
                </motion.div>
              </AnimatePresence>
            </motion.div>
          </PopoverAnchor>
          <PopoverContent
            sideOffset={8}
            className="flex w-96 flex-col gap-3 bg-card/90 dark:bg-card/50"
            style={noDragStyle}
          >
            {status.error && (
              <p className="text-[13px] text-destructive select-text">{status.error}</p>
            )}
            <ReleaseNotes changelog={latest.changelog} />
            {selfUpdates && (
              <p className="text-[13px] text-muted-foreground">{t('updater.restartHint')}</p>
            )}
            <div className="flex items-center gap-2">
              {selfUpdates ? (
                <>
                  <Button size="sm" variant="ghost" className="-ml-2" onClick={openRelease}>
                    <ExternalLink />
                    {t('updater.openOnGitHub')}
                  </Button>
                  <Button size="sm" className="ml-auto" onClick={startUpdate}>
                    {phase === 'failed' ? t('updater.retry') : t('common.update')}
                  </Button>
                </>
              ) : (
                <Button size="sm" className="ml-auto" onClick={openRelease}>
                  <ExternalLink />
                  {t('updater.openOnGitHub')}
                </Button>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </MotionConfig>,
    document.body
  )
}

export default UpdateBanner
