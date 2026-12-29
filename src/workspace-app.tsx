import { ErrorBoundary } from 'react-error-boundary'
import { BrowserRouter } from 'react-router-dom'
import { projectWorkspaceChanges } from '@/app/runtime/workspace/project-changes'
import { record } from '@/lib/diagnostics'
import App from './App'
import ErrorFallback from './components/ErrorBoundary'
import './index.css'

const stopProjections = projectWorkspaceChanges()

if (import.meta.hot) import.meta.hot.dispose(stopProjections)

export default function WorkspaceApp() {
  return (
    <ErrorBoundary
      FallbackComponent={ErrorFallback}
      onError={() => record('render', 'failed')}
    >
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  )
}
