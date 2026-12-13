import { normalizePath, paths } from './policy'
import { preloadComponent } from '@/lib/preload-component'
import { getExperienceTarget } from './experience-target'

export const experiencePage = preloadComponent(
  () => import('@/pages/experience/components/archive-page'),
)

export function isExperienceArchive(pathname: string) {
  return normalizePath(pathname) === paths.experience
}

let selected: string | undefined
let leave: (() => void) | undefined

export function selectExperienceArchive(key?: string) {
  if (selected === key) return

  leave?.()
  leave = undefined
  selected = key

  if (!key) return

  const target = getExperienceTarget(
    window.location.search,
    window.history.state?.usr,
  )

  import('@/pages/experience/startup')
    .then(({ beginExperienceVisit }) => {
      if (selected === key && isExperienceArchive(window.location.pathname))
        leave = beginExperienceVisit(target)
    })
    .catch(() => {
      if (selected === key) selected = undefined
    })
}
