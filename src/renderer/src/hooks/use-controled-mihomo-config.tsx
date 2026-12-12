import React, { createContext, use, ReactNode } from 'react'
import { toast } from 'sonner'
import useSWR from 'swr'
import {
  getControledMihomoConfig,
  patchControledMihomoConfig as patch,
  onIpc
} from '@renderer/utils/ipc'

interface ControledMihomoConfigContextType {
  controledMihomoConfig: Partial<MihomoConfig> | undefined
  mutateControledMihomoConfig: () => void
  patchControledMihomoConfig: (value: Partial<MihomoConfig>) => Promise<void>
}

const ControledMihomoConfigContext = createContext<ControledMihomoConfigContextType | undefined>(
  undefined
)

export const ControledMihomoConfigProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { data: controledMihomoConfig, mutate: mutateControledMihomoConfig } = useSWR(
    'getControledMihomoConfig',
    () => getControledMihomoConfig()
  )

  const patchControledMihomoConfig = async (value: Partial<MihomoConfig>): Promise<void> => {
    try {
      await patch(value)
    } catch (e) {
      toast.error(`${e}`)
    } finally {
      mutateControledMihomoConfig()
    }
  }

  React.useEffect(() => {
    return onIpc('controledMihomoConfigUpdated', () => {
      mutateControledMihomoConfig()
    })
  }, [mutateControledMihomoConfig])

  return (
    <ControledMihomoConfigContext
      value={{ controledMihomoConfig, mutateControledMihomoConfig, patchControledMihomoConfig }}
    >
      {children}
    </ControledMihomoConfigContext>
  )
}

export const useControledMihomoConfig = (): ControledMihomoConfigContextType => {
  const context = use(ControledMihomoConfigContext)
  if (context === undefined) {
    throw new Error('useControledMihomoConfig must be used within a ControledMihomoConfigProvider')
  }
  return context
}
