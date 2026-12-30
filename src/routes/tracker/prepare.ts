import { backgroundFailure } from '@/lib/diagnostics'

export async function preloadTracker(owner: string) {
  const [{ default: tracker, showFocusedTrackerJobs }, { preloadTrackerView }] =
    await Promise.all([
      import('@/modules/tracker/store'),
      import('@/pages/tracker/lib/preload-view'),
    ])

  const state = tracker.getState()

  if (state.accountScope.userId !== owner) return

  const mode = window.matchMedia('(max-width: 767px)').matches
    ? 'list'
    : state.viewMode

  preloadTrackerView(mode).catch(backgroundFailure.script)

  if (new URLSearchParams(window.location.search).get('focus') === '1')
    showFocusedTrackerJobs()

  return tracker.getState().ensureJobsView(mode)
}
