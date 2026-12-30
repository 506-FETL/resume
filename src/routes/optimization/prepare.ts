import { backgroundFailure } from '@/lib/diagnostics'
import { normalizePath, paths } from '../policy'
import { hasAuthCallback } from '@/modules/identity/adapters/callback'

export function isOptimizePage(pathname: string) {
  return normalizePath(pathname) === paths.optimize
}

export function prepareOptimizeReport(owner: string, resumeId?: string) {
  if (!isOptimizePage(window.location.pathname) || hasAuthCallback) return

  Promise.all([
    import('@/lib/data/query-client'),
    import('@/pages/optimize/store'),
  ])
    .then(([{ workspaceQueryClient: client }, { default: store }]) => {
      const state = store.getState()

      const query = resumeId
        ? state.reportQuery(resumeId, 'online')
        : state.reportQuery()

      if (query.queryKey[1] === owner) return client.prefetchQuery(query)
    })
    .catch(backgroundFailure.request)
}
