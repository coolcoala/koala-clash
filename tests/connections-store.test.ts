import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  attachConnectionsStore,
  useConnectionsStore,
  useConnectionsStream
} from '@renderer/store/connections-store'

let emit: (payload: ControllerConnections) => void
let unmount: () => void
let detach: () => void
let now: number
const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })

vi.mock('@renderer/utils/ipc', () => ({
  onIpc: (_channel: string, handler: typeof emit) => {
    emit = handler
    return () => {}
  },
  setMihomoConnectionsWanted: async () => {}
}))

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => () => void) => {
    unmount = effect()
  }
}))

beforeEach(() => {
  now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  page.visibilityState = 'visible'
  vi.stubGlobal('document', page)
  detach = attachConnectionsStore()
  useConnectionsStream()
})

afterEach(() => {
  unmount()
  detach()
  vi.unstubAllGlobals()
})

function sample(time: number, download: number, ids = ['a']): void {
  now = time
  const connections = ids.map(
    (id) =>
      ({
        id,
        metadata: {},
        download,
        upload: download / 2
      }) as ControllerConnectionDetail
  )
  emit({ downloadTotal: download, uploadTotal: download / 2, memory: 0, connections })
}

const state = useConnectionsStore.getState

it('uses elapsed seconds for each rate and never displays negative speeds after a counter reset', () => {
  sample(0, 10)
  expect(state().active[0].downloadSpeed).toBe(0)
  sample(500, 60)
  expect(state().active[0]).toMatchObject({ downloadSpeed: 100, uploadSpeed: 50 })
  sample(2500, 260)
  expect(state().active[0].downloadSpeed).toBe(100)
  sample(3000, 0)
  expect(state().active[0]).toMatchObject({ downloadSpeed: 0, uploadSpeed: 0 })
})

it('resumes with a fresh baseline and retains the history of rows closed during the pause', () => {
  sample(0, 100, ['a', 'b'])
  const previous = state().active
  state().togglePause()
  sample(10000, 1100)
  expect(state().active).toBe(previous)
  expect(state().info.downloadTotal).toBe(1100)
  state().togglePause()
  sample(11000, 1200)
  expect(state().active[0]).toMatchObject({ downloadSpeed: 0, uploadSpeed: 0 })
  expect(state().closed.map((c) => c.id)).toEqual(['b'])
  expect(previous[1].isActive).toBe(true)
  sample(12000, 1300)
  expect(state().active[0].downloadSpeed).toBe(100)
})

it('ignores late messages while hidden and starts fresh when the page is shown again', () => {
  sample(0, 100)
  page.visibilityState = 'hidden'
  page.dispatchEvent(new Event('visibilitychange'))
  sample(1000, 200)
  expect(state().info.downloadTotal).toBe(100)
  page.visibilityState = 'visible'
  page.dispatchEvent(new Event('visibilitychange'))
  sample(11000, 1200)
  expect(state().active[0].downloadSpeed).toBe(0)
  sample(11500, 1250)
  expect(state().active[0].downloadSpeed).toBe(100)
})

it('removes only the selected history in a single store update', () => {
  sample(0, 100, ['a', 'b', 'c'])
  sample(1000, 100, [])
  const listener = vi.fn()
  const unsubscribe = useConnectionsStore.subscribe(listener)
  state().clearClosed(['a', 'c'])
  unsubscribe()
  expect(listener).toHaveBeenCalledTimes(1)
  expect(state().closed.map((entry) => entry.id)).toEqual(['b'])
  state().clearClosed(null)
  expect(state().closed).toEqual([])
})

it('keeps streaming while another view still needs the connections', () => {
  const releaseFirst = unmount
  sample(0, 100)
  useConnectionsStream()
  releaseFirst()
  sample(500, 150)
  expect(state().active[0].downloadSpeed).toBe(100)
})
