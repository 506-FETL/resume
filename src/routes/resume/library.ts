import { backgroundFailure } from '@/lib/diagnostics'

let selected = false
let leave: (() => void) | undefined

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
    .catch(backgroundFailure.request)

  visit
    .then(({ openLibraryVisit }) => {
      if (selected && !leave) leave = openLibraryVisit()
    })
    .catch(() => {
      selected = false
    })
}
