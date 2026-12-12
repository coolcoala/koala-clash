import { EventEmitter } from 'node:events'
import type { WebContents } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadWithRecovery } from '../src/main/utils/windowRecovery'

function createWindow(load = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)) {
  const contents = Object.assign(new EventEmitter(), {
    isDestroyed: vi.fn(() => false),
    reload: vi.fn(),
    forcefullyCrashRenderer: vi.fn()
  })
  const log = vi.fn()
  const askRetry = vi.fn<(reason: string) => Promise<boolean>>().mockResolvedValue(false)
  loadWithRecovery(contents as unknown as WebContents, load, log, askRetry)
  return {
    contents,
    load,
    log,
    askRetry,
    fail: (code = -6, main = true) =>
      contents.emit('did-fail-load', {}, code, 'failed', 'file:///private/path', main),
    crash: (reason = 'crashed') =>
      contents.emit('render-process-gone', {}, { reason, exitCode: 3 }),
    destroy: () => {
      contents.isDestroyed.mockReturnValue(true)
      contents.emit('destroyed')
    }
  }
}

describe('main window recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('ignores cancelled navigations, failed subframes and a clean exit', async () => {
    const load = vi.fn<() => Promise<void>>().mockRejectedValue({ code: 'ERR_ABORTED' })
    const win = createWindow(load)
    win.fail(-3)
    win.fail(-6, false)
    win.crash('clean-exit')
    await vi.runAllTimersAsync()
    expect(win.log).not.toHaveBeenCalled()
    expect(load).toHaveBeenCalledTimes(1)
    expect(win.contents.reload).not.toHaveBeenCalled()
  })

  it('retries the initial target twice, coalescing events and rejected promises', async () => {
    const load = vi
      .fn<() => Promise<void>>()
      .mockRejectedValue({ errno: -6, path: '/private/path' })
    const win = createWindow(load)
    win.fail()
    win.crash()
    await vi.advanceTimersByTimeAsync(499)
    expect(load).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(load).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(999)
    expect(win.askRetry).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    win.fail()
    await vi.runAllTimersAsync()
    expect(load).toHaveBeenCalledTimes(3)
    expect(win.contents.reload).not.toHaveBeenCalled()
    expect(win.askRetry.mock.calls).toEqual([['load failed (-6)']])
    expect(win.log.mock.calls).toEqual(Array(3).fill(['load failed (-6)']))
  })

  it('does not let a stale promise rejection restart a successful replacement', async () => {
    const first = Promise.withResolvers<void>()
    const load = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    load.mockReturnValueOnce(first.promise)
    const win = createWindow(load)
    win.fail()
    await vi.advanceTimersByTimeAsync(500)
    win.contents.emit('did-finish-load')
    first.reject({ errno: -6 })
    await vi.runAllTimersAsync()
    expect(win.contents.reload).not.toHaveBeenCalled()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('reloads a hung page only once when killing it also emits a crash', async () => {
    const win = createWindow()
    win.contents.emit('did-finish-load')
    win.contents.forcefullyCrashRenderer.mockImplementation(() => {
      win.crash('killed')
    })
    win.contents.emit('unresponsive')
    win.contents.emit('unresponsive')
    await vi.runAllTimersAsync()
    expect(win.contents.forcefullyCrashRenderer).toHaveBeenCalledTimes(1)
    expect(win.contents.reload).toHaveBeenCalledTimes(1)
    expect(win.load).toHaveBeenCalledTimes(1)
  })

  it('falls back to the original target when Electron cannot reload the current page', async () => {
    const win = createWindow()
    win.contents.emit('did-finish-load')
    win.contents.reload.mockImplementation(() => {
      throw new Error('no navigation entry')
    })
    win.crash()
    await vi.advanceTimersByTimeAsync(1500)
    expect(win.contents.reload).toHaveBeenCalledTimes(1)
    expect(win.load).toHaveBeenCalledTimes(2)
    expect(win.askRetry).not.toHaveBeenCalled()
  })

  it('resets the retry budget only after a stable page', async () => {
    const win = createWindow()
    win.contents.emit('did-finish-load')
    win.crash()
    await vi.advanceTimersByTimeAsync(500)
    win.contents.emit('did-finish-load')
    await vi.advanceTimersByTimeAsync(9999)
    win.crash()
    await vi.advanceTimersByTimeAsync(1000)
    win.contents.emit('did-finish-load')
    await vi.advanceTimersByTimeAsync(10000)
    win.crash()
    await vi.advanceTimersByTimeAsync(500)
    expect(win.askRetry).not.toHaveBeenCalled()
    expect(win.contents.reload).toHaveBeenCalledTimes(3)
  })

  it('waits for a manual retry if preload repeatedly fails despite did-finish-load', async () => {
    const win = createWindow()
    const choice = Promise.withResolvers<boolean>()
    win.askRetry.mockReturnValueOnce(choice.promise)
    for (let i = 0; i < 3; i++) {
      win.contents.emit('preload-error', {}, '/private/preload.js', new Error('private error'))
      win.contents.emit('did-finish-load')
      await vi.runAllTimersAsync()
    }
    win.crash()
    expect(win.askRetry.mock.calls).toEqual([['preload failed']])
    expect(win.load).toHaveBeenCalledTimes(3)
    choice.resolve(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(win.load).toHaveBeenCalledTimes(4)
    win.fail()
    await vi.advanceTimersByTimeAsync(500)
    expect(win.load).toHaveBeenCalledTimes(5)
  })

  it('cancels pending work on destruction', async () => {
    const win = createWindow()
    win.fail()
    win.destroy()
    expect(vi.getTimerCount()).toBe(0)
    await vi.runAllTimersAsync()
    expect(win.load).toHaveBeenCalledTimes(1)
    expect(win.contents.reload).not.toHaveBeenCalled()
  })

  it('ignores a delayed retry choice after the window is destroyed', async () => {
    const load = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('missing'))
    const win = createWindow(load)
    const choice = Promise.withResolvers<boolean>()
    win.askRetry.mockReturnValueOnce(choice.promise)
    await vi.runAllTimersAsync()
    expect(win.askRetry).toHaveBeenCalledTimes(1)
    win.destroy()
    choice.resolve(true)
    await vi.runAllTimersAsync()
    expect(load).toHaveBeenCalledTimes(3)
  })
})
