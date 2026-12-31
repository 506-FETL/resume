import { backgroundFailure } from '@/lib/diagnostics'
import { accountIdentity } from '@/modules/identity/store/account'
import { experiencePage } from '@/routes/page-loaders'
import type { getExperienceTarget } from '@/routes/experience/target'

export function preloadExperience(
  owner: string,
  target: ReturnType<typeof getExperienceTarget>,
) {
  experiencePage.load().catch(backgroundFailure.script)

  return Promise.all([import('@/modules/experience/store'), import('./store')])
    .then(([sources, { useExperiencePageStore }]) => {
      if (accountIdentity.getState().userId !== owner) return

      const page = useExperiencePageStore.getState()

      if (target)
        return sources.preloadExperienceRead(target.sourceId, target.versionId)
      if (page.detailOpen && page.sourceId)
        return sources.preloadExperienceRead(page.sourceId, page.versionId)
      if (!page.deleting && !page.uploadOpen)
        return sources.preloadExperienceList(
          page.query,
          page.offset,
          page.filter === 'all' ? undefined : page.filter,
        )
    })
    .catch(backgroundFailure.request)
}
