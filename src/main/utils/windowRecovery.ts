import type { WebContents } from 'electron'

const MAX_RETRIES = 2
const STABLE_MS = 10_000

// A navigation may produce a rejected promise, a load failure and a renderer crash.
// Share one retry budget per window and only reset it after a stable page.
export function loadWithRecovery(
  contents: WebContents,
  load: () => Promise<void>,
  log: (message: string) => void,
  askRetry: (reason: string) => Promise<boolean>
): void {
  let retries = 0
  let retry: NodeJS.Timeout | undefined
  let stable: NodeJS.Timeout | undefined
  let stopped = false
  let generation = 0
  let loaded = false

  const start = async (): Promise<void> => {
    const current = ++generation
    try {
      // A failed first navigation has no usable URL to reload.
      if (loaded) contents.reload()
      else await load()
    } catch (error) {
      const { code, errno } = (error ?? {}) as NodeJS.ErrnoException
      if (current !== generation || code === 'ERR_ABORTED' || errno === -3) return
      loaded = false
      fail(typeof errno === 'number' ? `load failed (${errno})` : 'load failed')
    }
  }

  const fail = (reason: string): void => {
    if (stopped || retry || contents.isDestroyed()) return
    clearTimeout(stable)
    log(reason)
    if (retries >= MAX_RETRIES) {
      stopped = true
      // The page may never have mounted, so the prompt must be native.
      void askRetry(reason)
        .then((again) => {
          if (!again || contents.isDestroyed()) return
          retries = 0
          stopped = false
          void start()
        })
        .catch(() => log('could not show window recovery dialog'))
      return
    }
    retries++
    retry = setTimeout(() => {
      retry = undefined
      if (!contents.isDestroyed()) void start()
    }, 500 * retries)
  }

  contents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
    if (!mainFrame || code === -3) return // ERR_ABORTED, e.g. navigation was superseded
    loaded = false
    fail(`load failed (${code})`)
  })
  contents.on('preload-error', () => fail('preload failed'))
  contents.on('render-process-gone', (_event, { reason, exitCode }) => {
    if (reason !== 'clean-exit') fail(`renderer gone (${reason}, exit code ${exitCode})`)
  })
  contents.on('unresponsive', () => {
    if (stopped || retry || contents.isDestroyed()) return
    fail('renderer unresponsive')
    try {
      // The resulting render-process-gone event shares the scheduled retry.
      contents.forcefullyCrashRenderer()
    } catch {
      log('could not terminate unresponsive renderer')
    }
  })
  contents.on('did-finish-load', () => {
    if (retry || stopped) return
    loaded = true
    if (!retries) return
    clearTimeout(stable)
    stable = setTimeout(() => {
      retries = 0
    }, STABLE_MS)
  })
  contents.once('destroyed', () => {
    stopped = true
    clearTimeout(retry)
    clearTimeout(stable)
  })
  void start()
}
