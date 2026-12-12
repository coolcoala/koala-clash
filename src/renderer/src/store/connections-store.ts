import { useEffect } from 'react'
import { create } from 'zustand'
import { onIpc, setMihomoConnectionsWanted } from '@renderer/utils/ipc'

export interface ConnectionsInfo {
  uploadTotal: number
  downloadTotal: number
  memory: number
}

interface ConnectionsStore {
  active: ControllerConnectionDetail[]
  closed: ControllerConnectionDetail[]
  info: ConnectionsInfo
  isPaused: boolean
  togglePause: () => void
  clearClosed: (ids: string[] | null) => void
}

const MAX_CLOSED = 300

const initialInfo: ConnectionsInfo = {
  uploadTotal: 0,
  downloadTotal: 0,
  memory: 0
}

let previousSampleTime: number | undefined
let previousActiveMap = new Map<string, ControllerConnectionDetail>()
// Shared by the connections page and the process picker in the rules editor.
let streamSubscribers = 0
let streaming = false

export const useConnectionsStore = create<ConnectionsStore>((set) => ({
  active: [],
  closed: [],
  info: initialInfo,
  isPaused: false,
  togglePause: (): void => {
    // Keep the previous IDs for history, but never count paused traffic as one sample.
    previousSampleTime = undefined
    set((s) => ({ isPaused: !s.isPaused }))
  },
  clearClosed: (ids): void => {
    if (ids === null) return set({ closed: [] })
    const removed = new Set(ids)
    set((s) => ({ closed: s.closed.filter((conn) => !removed.has(conn.id)) }))
  }
}))

const handleIpcPayload = (payload: ControllerConnections): void => {
  // A message sent just before the stream stopped
  if (!streaming) return
  const { uploadTotal, downloadTotal, memory } = payload
  const state = useConnectionsStore.getState()
  const prevInfo = state.info

  const infoChanged =
    prevInfo.uploadTotal !== uploadTotal ||
    prevInfo.downloadTotal !== downloadTotal ||
    prevInfo.memory !== memory

  const info = infoChanged ? { uploadTotal, downloadTotal, memory } : prevInfo
  const incoming = payload.connections
  if (state.isPaused || !incoming) {
    if (infoChanged) useConnectionsStore.setState({ info })
    return
  }

  // The core requests 500 ms updates, but IPC delivery intervals can vary.
  const now = performance.now()
  const seconds = previousSampleTime === undefined ? 0 : (now - previousSampleTime) / 1000
  previousSampleTime = now
  const currentMap = new Map<string, ControllerConnectionDetail>()

  for (const conn of incoming) {
    if (conn.metadata.type === 'Inner') {
      conn.metadata.process = 'mihomo'
      conn.metadata.processPath = 'mihomo'
    }

    const pre = previousActiveMap.get(conn.id)
    conn.downloadSpeed =
      pre && seconds > 0 ? Math.max(0, conn.download - pre.download) / seconds : 0
    conn.uploadSpeed = pre && seconds > 0 ? Math.max(0, conn.upload - pre.upload) / seconds : 0
    conn.isActive = true

    previousActiveMap.delete(conn.id)
    currentMap.set(conn.id, conn)
  }

  let nextClosed = state.closed
  if (previousActiveMap.size > 0) {
    const newlyClosed: ControllerConnectionDetail[] = []
    for (const conn of previousActiveMap.values()) {
      newlyClosed.push({ ...conn, isActive: false, downloadSpeed: 0, uploadSpeed: 0 })
    }
    const merged = state.closed.concat(newlyClosed)
    nextClosed = merged.length > MAX_CLOSED ? merged.slice(merged.length - MAX_CLOSED) : merged
  }

  previousActiveMap = currentMap

  useConnectionsStore.setState({
    info,
    active: incoming,
    closed: nextClosed
  })
}

const setStreaming = (next: boolean): void => {
  if (!next) {
    previousSampleTime = undefined
    previousActiveMap.clear()
  }
  streaming = next
  setMihomoConnectionsWanted(next).catch(() => {})
}

const syncVisibility = (): void => setStreaming(document.visibilityState === 'visible')

export const useConnectionsStream = (): void => {
  useEffect(() => {
    streamSubscribers++
    if (streamSubscribers === 1) {
      // Always send the initial state, even if a previous renderer was reloaded.
      syncVisibility()
      document.addEventListener('visibilitychange', syncVisibility)
    }
    return (): void => {
      streamSubscribers--
      if (streamSubscribers === 0) {
        document.removeEventListener('visibilitychange', syncVisibility)
        setStreaming(false)
      }
    }
  }, [])
}

let attached = false
let detachIpc: (() => void) | null = null

export const attachConnectionsStore = (): (() => void) => {
  if (attached) {
    return () => {
      /* already attached, noop detach */
    }
  }
  attached = true

  detachIpc = onIpc<[ControllerConnections]>('mihomoConnections', handleIpcPayload)

  return (): void => {
    if (!attached) return
    attached = false
    detachIpc?.()
    detachIpc = null
    previousSampleTime = undefined
    previousActiveMap.clear()
    useConnectionsStore.setState({
      active: [],
      closed: [],
      info: initialInfo,
      isPaused: false
    })
  }
}
