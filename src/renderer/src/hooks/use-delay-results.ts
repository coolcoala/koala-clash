import { useCallback, useEffect, useRef } from 'react'
import { KeyedMutator } from 'swr'
import { withDelays } from '@renderer/utils/delay-test'

// Results of a group test go into the cached groups at most twice a second. Fetching every group
// from the core after each result kept a large test busy with refetches and re-renders.
// `onFlush` gets the names whose results have just gone in, so that what waits on them ends in the
// same render as the numbers appear.
export function useDelayResults(
  mutate: KeyedMutator<ControllerMixedGroup[]>,
  onFlush?: (names: string[]) => void
): { recordDelay: (name: string, delay: number) => void; flushDelays: () => void } {
  const pendingRef = useRef(new Map<string, number>())
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flushDelays = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const delays = pendingRef.current
    if (delays.size === 0) return
    pendingRef.current = new Map()
    const time = new Date().toISOString()
    mutate((current) => current && withDelays(current, delays, time), { revalidate: false })
    onFlush?.([...delays.keys()])
  }, [mutate, onFlush])

  const recordDelay = useCallback(
    (name: string, delay: number) => {
      pendingRef.current.set(name, delay)
      if (!timerRef.current) {
        timerRef.current = setTimeout(flushDelays, 500)
      }
    },
    [flushDelays]
  )

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  return { recordDelay, flushDelays }
}
