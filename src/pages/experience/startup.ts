import { backgroundFailure } from '@/lib/diagnostics'
import useUserStore from '@/modules/identity/store'
import { experiencePage } from '@/routes/page-loaders'
import type { getExperienceTarget } from '@/routes/experience/target'

export function beginExperienceVisit(
  target: ReturnType<typeof getExperienceTarget>,
) {
  let active = true

  function prepare() {
    const user = useUserStore.getState().currentUser

    if (!user) return

    experiencePage.load().catch(backgroundFailure.script)

    Promise.all([
      import('@/modules/experience/store'),
      import('./store'),
      import('./utils'),
    ])
      .then(
        ([
          sources,
          { useExperiencePageStore },
          { getExperienceListSource },
        ]) => {
          const data = sources.useExperienceSourcesStore.getState()

          if (!active || data.ownerId !== user.id) return

          const page = useExperiencePageStore.getState()
          const kind = page.filter === 'all' ? undefined : page.filter

          const sourceId =
            target?.sourceId ?? (page.detailOpen ? page.sourceId : null)

          if (sourceId) {
            const requestedVersion = target ? target.versionId : page.versionId

            const versionId =
              requestedVersion ??
              getExperienceListSource(data, page, sourceId)?.currentVersionId

            return sources.preloadExperienceRead(
              sourceId,
              versionId ?? undefined,
            )
          }
          if (!page.deleting && !page.uploadOpen)
            return sources.preloadExperienceList(page.query, page.offset, kind)
        },
      )
      .catch(backgroundFailure.request)
  }

  const unsubscribe = useUserStore.subscribe((state, previous) => {
    if (state.currentUser?.id !== previous.currentUser?.id) prepare()
  })

  prepare()

  return () => {
    active = false
    unsubscribe()
  }
}
