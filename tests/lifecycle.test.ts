import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isStopping, stopChildProcess } from '../src/main/core/childLifecycle'

function createChild(exitCode: number | null = null) {
  const child = Object.assign(new EventEmitter(), {
    pid: 123,
    exitCode,
    signalCode: null,
    killed: false,
    kill: vi.fn((_signal: NodeJS.Signals) => {
      child.killed = true
      return true
    })
  })
  return child as typeof child & ChildProcess
}

describe('child shutdown', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('escalates delivered signals until the hard deadline even without any exit event', async () => {
    const child = createChild()
    const log = vi.fn()
    const stop = stopChildProcess(child, log)
    expect(isStopping(child)).toBe(true)
    expect(stopChildProcess(child, log)).toBe(stop)
    await vi.advanceTimersByTimeAsync(2999)
    expect(child.killed).toBe(true)
    expect(child.kill.mock.calls).toEqual([['SIGINT']])
    await vi.advanceTimersByTimeAsync(3000)
    expect(child.kill.mock.calls).toEqual([['SIGINT'], ['SIGTERM']])
    await vi.advanceTimersByTimeAsync(1)
    await stop
    expect(child.kill.mock.calls).toEqual([['SIGINT'], ['SIGTERM'], ['SIGKILL']])
    expect(child.listenerCount('exit')).toBe(0)
    expect(child.listenerCount('close')).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['exit', 'close'])(
    'clears both timers on %s without removing other listeners',
    async (event) => {
      const child = createChild()
      const onClose = vi.fn()
      child.on('close', onClose)
      const stop = stopChildProcess(child, vi.fn())
      await vi.advanceTimersByTimeAsync(1)
      child.emit(event)
      await stop
      expect(vi.getTimerCount()).toBe(0)
      expect(child.kill).toHaveBeenCalledTimes(1)
      expect(child.listeners('close')).toEqual([onClose])
    }
  )

  it('does not send any signal after a confirmed exit', async () => {
    const child = createChild(0)
    await stopChildProcess(child, vi.fn())
    expect(child.kill).not.toHaveBeenCalled()
  })

  it('does not let signal errors or a missing close event block shutdown', async () => {
    const child = createChild()
    const log = vi.fn()
    child.kill.mockImplementation(() => {
      throw new Error('failed')
    })
    const stop = stopChildProcess(child, log)
    await vi.advanceTimersByTimeAsync(6000)
    await stop
    expect(log).toHaveBeenCalledTimes(3)
    expect(vi.getTimerCount()).toBe(0)
  })
})
