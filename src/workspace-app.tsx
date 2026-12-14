import { record } from '@/lib/diagnostics'
import { ErrorBoundary } from 'react-error-boundary'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import ErrorFallback from './components/ErrorBoundary'
import './index.css'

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
