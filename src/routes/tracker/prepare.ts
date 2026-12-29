import { backgroundFailure } from '@/lib/diagnostics'
import { normalizePath, paths } from '../policy'
import { hasAuthCallback } from '@/modules/identity/adapters/callback'

export function isTrackerPage(pathname: string) {
  return normalizePath(pathname) === paths.tracker
}

let active = false
let unsubscribe: (() => void) | undefined

export function selectTrackerPage(selected: boolean) {
  if (selected === active) return

  active = selected
  unsubscribe?.()
  unsubscribe = undefined

  const current = () =>
    active && !hasAuthCallback && isTrackerPage(window.location.pathname)

  if (!current()) return

  import('@/modules/identity/store')
    .then(({ default: users }) => {
      if (!current() || unsubscribe) return

      function prepare() {
        const owner = users.getState().currentUser?.id

        if (!owner || !current()) return

        import('@/pages/tracker').catch(backgroundFailure.script)

        const mobile = window.matchMedia('(max-width: 767px)').matches
        const view = import('@/pages/tracker/lib/preload-view')

        if (mobile)
          view
            .then(({ preloadTrackerView }) => preloadTrackerView('list'))
            .catch(backgroundFailure.request)
        else view.catch(backgroundFailure.request)

        import('@/modules/tracker/store')
          .then(({ default: tracker, showFocusedTrackerJobs }) => {
            if (!current() || tracker.getState().accountScope.userId !== owner)
              return

            const mode = mobile ? 'list' : tracker.getState().viewMode
            const params = new URLSearchParams(window.location.search)

            if (!mobile)
              view
                .then(({ preloadTrackerView }) => preloadTrackerView(mode))
                .catch(backgroundFailure.request)
            if (params.get('focus') === '1') showFocusedTrackerJobs()

            tracker
              .getState()
              .ensureJobsView(mode)
              .catch(backgroundFailure.request)
          })
          .catch(backgroundFailure.request)
      }

      unsubscribe = users.subscribe((state, previous) => {
        if (state.currentUser?.id !== previous.currentUser?.id) prepare()
      })

      prepare()
    })
    .catch(backgroundFailure.request)
}
