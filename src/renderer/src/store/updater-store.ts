import { create } from 'zustand'
import { onIpc } from '@renderer/utils/ipc'

export interface UpdaterStatus {
  downloading: boolean
  progress: number
  error?: string
}

interface UpdaterStore extends UpdaterStatus {
  // The newer release found by the automatic check or by the one in Settings; the banner shows it
  latest: AppVersion | null
  // The release notes under the banner
  notesOpen: boolean
  setStatus: (status: UpdaterStatus) => void
  reset: () => void
  showUpdate: (latest: AppVersion, openNotes?: boolean) => void
  setNotesOpen: (open: boolean) => void
}

// error is listed so that reset clears it: set merges into the state
const initialStatus: UpdaterStatus = {
  downloading: false,
  progress: 0,
  error: undefined
}

export const useUpdaterStore = create<UpdaterStore>((set) => ({
  ...initialStatus,
  latest: null,
  notesOpen: false,
  setStatus: (status): void => set(status),
  reset: (): void => set(initialStatus),
  showUpdate: (latest, openNotes): void =>
    set((s) => ({ latest, notesOpen: openNotes ?? s.notesOpen })),
  setNotesOpen: (open): void => set({ notesOpen: open })
}))

let attached = false
let detachIpc: (() => void) | null = null

export const attachUpdaterStore = (): (() => void) => {
  if (attached) {
    return () => {
      /* already attached, noop detach */
    }
  }
  attached = true

  detachIpc = onIpc<[UpdaterStatus]>('update-status', (payload) => {
    useUpdaterStore.setState({
      downloading: payload.downloading,
      progress: payload.progress,
      error: payload.error
    })
  })

  return (): void => {
    if (!attached) return
    attached = false
    detachIpc?.()
    detachIpc = null
  }
}
