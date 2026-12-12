import { EventEmitter } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import {
  setControllerViaService,
  startMihomoLogs,
  startMihomoTraffic,
  stopMihomoLogs,
  stopMihomoTraffic
} from '../src/main/core/mihomoApi'

class FixtureSocket extends EventEmitter {
  readyState = 0
  onclose!: () => void
  onmessage!: (event: { data: string }) => void
  close = vi.fn(() => this.emit('error', new Error('closed before ready')))
}

const { connect, send } = vi.hoisted(() => ({ connect: vi.fn(), send: vi.fn() }))
vi.mock('../src/main/service/api', () => ({ createServiceWebSocket: connect }))
vi.mock('../src/main/windowState', () => ({
  mainWindow: null,
  tray: null,
  customTrayWindow: null,
  showError: vi.fn()
}))
vi.mock('../src/main/utils/safeSend', () => ({ safeSend: send }))
vi.mock('../src/main/config/app', () => ({}))
vi.mock('../src/main/config/profileStore', () => ({}))
vi.mock('../src/main/config/mihomoStore', () => ({}))
vi.mock('../src/main/core/factory', () => ({}))
vi.mock('../src/main/utils/dirs', () => ({}))

afterEach(() => {
  stopMihomoTraffic()
  stopMihomoLogs()
  setControllerViaService(false)
  vi.clearAllMocks()
})

it('closes connecting traffic sockets and ignores late messages and close events', async () => {
  setControllerViaService(true)
  const old = new FixtureSocket()
  const current = new FixtureSocket()
  connect.mockReturnValueOnce(old).mockReturnValueOnce(current)
  await startMihomoTraffic()
  await startMihomoTraffic()
  expect(old.close).toHaveBeenCalledOnce()
  old.onclose()
  old.onmessage({ data: '{}' })
  current.onmessage({ data: 'invalid' })
  expect(send).not.toHaveBeenCalled()
  current.onmessage({ data: '{"up":10,"down":20}' })
  expect(send).toHaveBeenCalledWith(null, 'mihomoTraffic', { up: 10, down: 20 })
  stopMihomoTraffic()
  current.onclose()
  expect(current.close).toHaveBeenCalledOnce()
  expect(connect).toHaveBeenCalledTimes(2)
})

it('flushes the last log batch only once and never reconnects a superseded stream', () => {
  setControllerViaService(true)
  const old = new FixtureSocket()
  const current = new FixtureSocket()
  connect.mockReturnValueOnce(old).mockReturnValueOnce(current)
  startMihomoLogs('info')
  old.onmessage({ data: '{"payload":"last"}' })
  startMihomoLogs('debug')
  old.onclose()
  old.onmessage({ data: '{"payload":"obsolete"}' })
  stopMihomoLogs()
  current.onclose()
  expect(connect).toHaveBeenCalledTimes(2)
  expect(send).toHaveBeenCalledOnce()
  expect(send).toHaveBeenCalledWith(null, 'mihomoLogs', [{ payload: 'last' }])
})
