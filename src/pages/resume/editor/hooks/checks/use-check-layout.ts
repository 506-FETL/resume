import type { RefObject } from 'react'
import type { ResumeDocumentState } from '@/modules/template/ui/pagination/types'
import { useEffect } from 'react'
import isEqual from 'es-toolkit/compat/isEqual'
import { checkResumeLayout } from '@/modules/optimization/application/content-check'
import useResumeStore from '@/modules/resume/store/form'
import { useResumeCheckStore } from '../../store/checks'

export function useCheckLayout(
  rootRef: RefObject<HTMLDivElement | null>,
  documentState: ResumeDocumentState,
  review: boolean,
) {
  const revision = useResumeCheckStore((state) => state.snapshotRevision)
  const sessionId = useResumeCheckStore((state) => state.sessionId)

  useEffect(() => {
    if (sessionId === null || revision === null || review) return

    const frame = requestAnimationFrame(() => {
      const form = useResumeStore.getState()

      if (
        form.documentSessionId !== sessionId ||
        form.documentChangeRevision !== revision
      )
        return

      const issues = checkResumeLayout(
        form.getPersistedSnapshot(),
        documentState.status === 'ready' ? rootRef.current : null,
      )

      const previous = useResumeCheckStore.getState()

      const unchanged = isEqual(previous.layoutIssues, issues)

      if (unchanged && previous.layoutRevision === revision) return

      useResumeCheckStore.setState({
        layoutIssues: unchanged ? previous.layoutIssues : issues,
        layoutRevision: revision,
      })
    })

    return () => cancelAnimationFrame(frame)
  }, [sessionId, revision, documentState, review, rootRef])
}
