import { useEffect } from 'react'
import { resumeChanges } from '@/modules/resume/application/changes'
import { bindEditorDocumentSync } from '@/modules/review/application/working-document'
import { usePrepareWorkingCommentWrite } from './prepare-write'
import { registerWorkingDocumentSync } from '@/modules/review/flows/sync/subscriptions'
import {
  useResumeCommentContext,
  useResumeCommentStore,
} from '@/modules/review/flows/threads/context'

export function useWorkingDocumentCommentSync(
  resumeId: string,
  enabled = true,
) {
  const { client, store, refreshThreads } = useResumeCommentContext()
  const scopeId = useResumeCommentStore((state) => state.scope?.id)
  const prepareWrite = usePrepareWorkingCommentWrite(resumeId)

  useEffect(() => {
    if (!enabled) return

    let cancelled = false

    const sync = bindEditorDocumentSync({
      resumeId,
      client,
      cancelled: () => cancelled,
      now: () => new Date(),
      currentScope: () => store.getState().scope,
      replaceScope: (scope) => store.getState().replaceScope(scope),
      applyDocumentSync: (result) => {
        const { scope, lastEventSeq } = store.getState()

        store.getState().applyDocumentSync(result)

        if (
          scope &&
          result.documentRevision >= scope.documentRevision &&
          result.eventSeq > lastEventSeq + 1
        )
          refreshThreads().catch(() => {})
      },
    })

    const unregister = registerWorkingDocumentSync(resumeId, sync)

    const unsubscribe = resumeChanges.subscribe((owner, change) => {
      if (change === 'version' && owner === client.getAuthenticatedUserId())
        return refreshThreads()
    })

    return () => {
      cancelled = true
      unregister()
      unsubscribe()
    }
  }, [client, enabled, resumeId, store, refreshThreads])

  useEffect(() => {
    if (!enabled || !scopeId) return

    let cancelled = false

    prepareWrite().catch((error: unknown) => {
      if (!cancelled)
        store
          .getState()
          .setContentNotice(
            error instanceof Error ? error.message : '评论文档同步失败，请重试',
          )
    })

    return () => {
      cancelled = true
    }
  }, [enabled, prepareWrite, scopeId, store])
}
