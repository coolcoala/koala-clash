import React from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider as NextThemesProvider } from 'next-themes'
import '@renderer/assets/traymenu.css'
// Without it every label in this window rendered as its translation key
import '@renderer/i18n'
import TrayMenuApp from '@renderer/TrayMenuApp'
import BaseErrorBoundary from './components/base/base-error-boundary'
import { AppConfigProvider } from './hooks/use-app-config'
import { ControledMihomoConfigProvider } from './hooks/use-controled-mihomo-config'
import { GroupsProvider } from './hooks/use-groups'

// On Windows 10 the menu opens fully transparent, so the frame it had when hidden cannot flash; the
// main process makes it opaque once a frame drawn after the window was shown again is on screen
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return
  requestAnimationFrame(() =>
    requestAnimationFrame(() => window.electron.ipcRenderer.send('customTray:painted'))
  )
})

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <NextThemesProvider attribute="class" enableSystem defaultTheme="dark">
      <BaseErrorBoundary>
        <AppConfigProvider>
          <ControledMihomoConfigProvider>
            <GroupsProvider>
              <TrayMenuApp />
            </GroupsProvider>
          </ControledMihomoConfigProvider>
        </AppConfigProvider>
      </BaseErrorBoundary>
    </NextThemesProvider>
  </React.StrictMode>
)
