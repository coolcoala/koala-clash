import { useCallback } from 'react'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { useGroups } from '@renderer/hooks/use-groups'
import { mihomoCloseAllConnections, patchMihomoConfig } from '@renderer/utils/ipc'

interface UseOutboundModeResult {
  mode: OutboundMode | undefined
  setMode: (mode: OutboundMode) => Promise<void>
}

// Switches rule / global / direct from the main window: saves the mode, applies it to the
// running core, drops connections opened under the old mode and refreshes the tray menu.
export const useOutboundMode = (): UseOutboundModeResult => {
  const { controledMihomoConfig, patchControledMihomoConfig } = useControledMihomoConfig()
  const { mutate: mutateGroups } = useGroups()
  const { appConfig } = useAppConfig()
  const { autoCloseConnection = true } = appConfig || {}

  const setMode = useCallback(
    async (mode: OutboundMode): Promise<void> => {
      await patchControledMihomoConfig({ mode })
      await patchMihomoConfig({ mode })
      if (autoCloseConnection) {
        await mihomoCloseAllConnections()
      }
      mutateGroups()
      window.electron.ipcRenderer.send('updateTrayMenu')
    },
    [patchControledMihomoConfig, autoCloseConnection, mutateGroups]
  )

  return { mode: controledMihomoConfig?.mode, setMode }
}
