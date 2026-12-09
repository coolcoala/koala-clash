import { useEffect } from 'react'
import useSWR from 'swr'
import { getSkippedRules, onIpc } from '@renderer/utils/ipc'
import { subscribeCoreStarted } from '@renderer/store/core-lifecycle-store'

// Own rules the core is running without, as of the last built config. The list is rebuilt on
// every start and hot reload, both of which end with rulesUpdated
export const useSkippedRules = (): SkippedRule[] => {
  const { data, mutate } = useSWR('getSkippedRules', getSkippedRules)

  useEffect(() => {
    const detachIpc = onIpc('rulesUpdated', () => {
      mutate()
    })
    const unsubscribe = subscribeCoreStarted(() => {
      mutate()
    })
    return (): void => {
      detachIpc()
      unsubscribe()
    }
  }, [mutate])

  return data?.rules ?? []
}
