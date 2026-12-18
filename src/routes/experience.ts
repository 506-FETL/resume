import { normalizePath, paths } from './policy'
import { preloadComponent } from '@/lib/preload-component'
import { getExperienceTarget } from './experience-target'

export const experiencePage = preloadComponent(
  () => import('@/pages/experience/components/archive-page'),
)

export function isExperienceArchive(pathname: string) {
  return normalizePath(pathname) === paths.experience
}

let selected: { key: string; leave?: () => void } | undefined

export function selectExperienceArchive(key?: string) {
  if (selected?.key === key) return

  selected?.leave?.()

  if (!key) {
    selected = undefined

    return
  }

  // 后退会复用同一个历史记录的 key，已离开的访问不能再建立订阅。
  const visit = { key }

  selected = visit

  const target = getExperienceTarget(
    window.location.search,
    window.history.state?.usr,
  )

  import('@/pages/experience/startup')
    .then(({ beginExperienceVisit }) => {
      if (selected === visit && isExperienceArchive(window.location.pathname))
        selected.leave = beginExperienceVisit(target)
    })
    .catch(() => {
      if (selected === visit) selected = undefined
    })
}
