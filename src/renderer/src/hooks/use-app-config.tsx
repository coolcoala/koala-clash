import React, { createContext, use, ReactNode } from 'react'
import { toast } from 'sonner'
import useSWR from 'swr'
import { getAppConfig, patchAppConfig as patch, onIpc } from '@renderer/utils/ipc'

interface AppConfigContextType {
  appConfig: AppConfig | undefined
  mutateAppConfig: () => void
  patchAppConfig: (value: Partial<AppConfig>) => Promise<void>
}

const AppConfigContext = createContext<AppConfigContextType | undefined>(undefined)

export const AppConfigProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { data: appConfig, mutate: mutateAppConfig } = useSWR('getConfig', () => getAppConfig())

  const patchAppConfig = async (value: Partial<AppConfig>): Promise<void> => {
    try {
      await patch(value)
    } catch (e) {
      toast.error(`${e}`)
    } finally {
      mutateAppConfig()
    }
  }

  React.useEffect(() => {
    return onIpc('appConfigUpdated', () => {
      mutateAppConfig()
    })
  }, [mutateAppConfig])

  return (
    <AppConfigContext value={{ appConfig, mutateAppConfig, patchAppConfig }}>
      {children}
    </AppConfigContext>
  )
}

export const useAppConfig = (): AppConfigContextType => {
  const context = use(AppConfigContext)
  if (context === undefined) {
    throw new Error('useAppConfig must be used within an AppConfigProvider')
  }
  return context
}
