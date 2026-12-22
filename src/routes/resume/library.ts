import { normalizePath, paths } from '../policy'
import { preloadComponent } from '@/lib/loading/preload-component'

export const resumeLibraryPage = preloadComponent(
  () => import('@/pages/resume/components/library-page'),
)

let selected = false
let leave: (() => void) | undefined

export function isResumeLibrary(pathname: string) {
  return normalizePath(pathname) === paths.library
}

export function selectResumeLibrary(active: boolean) {
  if (selected === active) return

  selected = active

  if (!active) {
    leave?.()
    leave = undefined

    return
  }

  const visit = import('@/pages/resume/store/visit')

  import('@/pages/resume/store/cards')
    .then(({ prepareAccountCards }) => {
      if (!selected || leave) return

      const stop = prepareAccountCards()

      return visit.finally(stop)
    })
    .catch(() => {})

  visit
    .then(({ openLibraryVisit }) => {
      if (selected && !leave) leave = openLibraryVisit()
    })
    .catch(() => {
      selected = false
    })
}
