import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { AppProvider } from './app/context'
import { App } from './app/App'
import { ErrorBoundary } from './app/ErrorBoundary'
import { StorageAlertBar } from './app/StorageAlertBar'
import { watchUnhandledStorageFailures } from './app/storageAlert'
import { getLang } from './core/i18n'

document.documentElement.lang = getLang()
// a write nobody waited for that the browser storage refused: the alert at the top says so (app/storageAlert.ts)
watchUnhandledStorageFailures()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* above the provider of the app data: its first queries of the database run before any screen, and a database that does
        not open must end on a screen that says so, not on a white page */}
    <ErrorBoundary>
      <AppProvider>
        <App />
      </AppProvider>
    </ErrorBoundary>
    <StorageAlertBar />
  </StrictMode>,
)
