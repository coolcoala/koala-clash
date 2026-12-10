import { useEffect } from 'react'
import useSWR from 'swr'
import { getEffectivePorts } from '@renderer/utils/ipc'
import { useControledMihomoConfig } from './use-controled-mihomo-config'

/*
 * The mixed port the core listens on: the profile's own, unless the user has set one in the app
 * settings. The app settings alone say 0 for a port the subscription declares, so they must not
 * decide whether the system proxy has a port to point at. undefined until known: nothing is
 * blocked on a guess, and no warning flashes up while it loads.
 */
export function useMixedPort(currentProfileId: string | undefined): number | undefined {
  const { controledMihomoConfig } = useControledMihomoConfig()
  const appPort = controledMihomoConfig?.['mixed-port']
  // Shares the cache of the ports section, which refreshes it after a port is changed there
  const { data: ports, mutate } = useSWR('getEffectivePorts', getEffectivePorts)

  // Another profile, or a port changed elsewhere, can change the port that applies
  useEffect(() => {
    mutate()
  }, [currentProfileId, appPort, mutate])

  return ports?.['mixed-port'].value
}
