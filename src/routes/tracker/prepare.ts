import { backgroundFailure } from '@/lib/diagnostics'

export async function preloadTracker(owner: string) {
  if (!owner) return

  const [
    { default: tracker, showFocusedTrackerJobs },
    { preloadTrackerView },
    { workspaceQueryClient },
  ] = await Promise.all([
    import('@/modules/tracker/store'),
    import('@/pages/tracker/lib/preload-view'),
    import('@/lib/data/query-client'),
  ])

  const state = tracker.getState()

  const mode = window.matchMedia('(max-width: 767px)').matches
    ? 'list'
    : state.viewMode

  preloadTrackerView(mode).catch(backgroundFailure.script)

  if (new URLSearchParams(window.location.search).get('focus') === '1')
    showFocusedTrackerJobs()

  return workspaceQueryClient.prefetchInfiniteQuery(
    state.jobPages(mode, mode === 'board' ? 'saved' : 'list'),
  )
}
