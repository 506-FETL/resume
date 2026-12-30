import { backgroundFailure } from '@/lib/diagnostics'
import { experiencePage } from '@/routes/page-loaders'
import type { getExperienceTarget } from '@/routes/experience/target'

export function preloadExperience(
  owner: string,
  target: ReturnType<typeof getExperienceTarget>,
) {
  experiencePage.load().catch(backgroundFailure.script)

  return Promise.all([
    import('@/modules/experience/store'),
    import('./store'),
    import('./utils'),
  ])
    .then(
      ([sources, { useExperiencePageStore }, { getExperienceListSource }]) => {
        const data = sources.useExperienceSourcesStore.getState()

        if (data.ownerId !== owner) return

        const page = useExperiencePageStore.getState()
        const kind = page.filter === 'all' ? undefined : page.filter

        const sourceId =
          target?.sourceId ?? (page.detailOpen ? page.sourceId : null)

        if (sourceId) {
          const requestedVersion = target ? target.versionId : page.versionId

          const versionId =
            requestedVersion ??
            getExperienceListSource(data, page, sourceId)?.currentVersionId

          return sources.preloadExperienceRead(sourceId, versionId ?? undefined)
        }
        if (!page.deleting && !page.uploadOpen)
          return sources.preloadExperienceList(page.query, page.offset, kind)
      },
    )
    .catch(backgroundFailure.request)
}
