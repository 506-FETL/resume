import { useEffect } from 'react'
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
  const { client, store } = useResumeCommentContext()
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
      applyDocumentSync: (result) => store.getState().applyDocumentSync(result),
    })

    const unregister = registerWorkingDocumentSync(resumeId, sync)

    return () => {
      cancelled = true
      unregister()
    }
  }, [client, enabled, resumeId, store])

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
