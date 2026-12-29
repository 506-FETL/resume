import { backgroundFailure } from '@/lib/diagnostics'
import { normalizePath, paths } from '../policy'
import { hasAuthCallback } from '@/modules/identity/adapters/callback'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'

export function isHistoryPage(pathname: string) {
  return normalizePath(pathname) === paths.history
}

interface HistoryVisit {
  jobId: string | null
  target?: string
  unsubscribe?: () => void
  releaseOptions?: () => void
  releaseVersions?: () => void
}

let visit: HistoryVisit | undefined

export function selectHistoryPage(
  active: boolean,
  jobId: string | null,
  preload?: () => Promise<unknown>,
) {
  if (active && visit?.jobId === jobId) return

  visit?.unsubscribe?.()
  visit?.releaseOptions?.()
  visit?.releaseVersions?.()
  visit = undefined

  if (!active || !isHistoryPage(window.location.pathname)) return

  const current: HistoryVisit = { jobId }

  visit = current

  Promise.all([
    import('@/modules/identity/store'),
    import('@/modules/resume/store/current'),
  ])
    .then(([{ default: users }, { default: resumes }]) => {
      if (visit !== current) return

      const prepare = () => {
        const owner = users.getState().currentUser?.id

        if (!owner) {
          current.target = undefined

          return
        }

        preload?.().catch(backgroundFailure.script)

        if (!jobId && !hasAuthCallback)
          prepareHistoryTarget(owner, null, resumes.getState().resumeId)
      }

      current.unsubscribe = users.subscribe((state, previous) => {
        if (state.currentUser?.id !== previous.currentUser?.id) prepare()
      })

      prepare()
    })
    .catch(backgroundFailure.script)
}

export function prepareHistoryTarget(
  owner: string,
  jobId: string | null,
  id: string | null,
) {
  if (
    !isHistoryPage(window.location.pathname) ||
    (new URLSearchParams(window.location.search).get('jobId') || null) !== jobId
  )
    return

  selectHistoryPage(true, jobId)

  const current = visit
  const resumeId = isCloudResumeId(id) ? id : null
  const target = JSON.stringify([owner, resumeId])

  if (!current || current.target === target) return

  current.target = target

  if (!resumeId) {
    current.releaseVersions?.()
    current.releaseVersions = undefined
  }

  const active = () => current === visit && current.target === target

  Promise.all([
    import('@/pages/history/store/options'),
    import('@/modules/identity/store'),
  ])
    .then(([options, { default: users }]) => {
      if (!active() || users.getState().currentUser?.id !== owner) return

      current.releaseOptions = options.resetHistoryOptions

      if (!resumeId) return options.preloadResumeOptions(owner)
    })
    .catch(backgroundFailure.request)

  if (resumeId) {
    import('@/pages/history/components/workspace').catch(
      backgroundFailure.script,
    )

    Promise.all([
      import('@/pages/history/store'),
      import('@/modules/identity/store'),
    ])
      .then(([{ default: history }, { default: users }]) => {
        if (!active() || users.getState().currentUser?.id !== owner) return

        current.releaseVersions = () => history.getState().init(null)

        return history.getState().init(resumeId)
      })
      .catch(() => {
        if (active()) current.target = undefined
      })
  }
}
