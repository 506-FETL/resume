import { useConversationList } from '../conversation/conversation-reads'
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { isResumeNotFoundError } from '@/modules/resume/contracts/identity'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import useAssistantStore from '@/modules/assistant/store'
import { resumeKey } from './canvas-resources'
import { type CanvasResume, readCanvasResume } from './canvas-resume'

export function useCanvasPreview() {
  const owner = useUserStore((s) => s.currentUser?.id)
  const current = useCurrentResumeStore((s) => s.resumeId)
  const explicit = useAssistantStore((s) => s.explicitPreviewResumeId)

  const visible = useAssistantStore(
    (s) =>
      s.canvasActiveTab === 'resume' &&
      (s.layoutMode === 'drawer' ? s.canvasMobileOpen : s.canvasOpen),
  )

  const waiting = useAssistantStore(
    (s) => s.pendingConversationId === undefined,
  )

  const targetId = useAssistantStore(
    (s) => s.pendingConversationId ?? s.activeConversationId,
  )

  const bound = useConversationList().data?.find(
    (row) => row.id === targetId,
  )?.resumeId

  const enabled = visible && !!owner && (!waiting || !!explicit)

  const { data, error } = useQuery({
    queryKey: [...resumeKey, owner, explicit, bound, current],
    enabled,
    networkMode: 'always',
    staleTime: 0,
    queryFn: async ({ client, queryKey, signal }) => {
      const previous = useAssistantStore.getState().previewResumeId
      const cached = client.getQueryData<CanvasResume | null>(queryKey)

      const targets = explicit
        ? [explicit]
        : [
            ...new Set(
              [bound, current, previous].filter((id): id is string => !!id),
            ),
            null,
          ]

      for (const target of targets) {
        signal.throwIfAborted()

        try {
          return await readCanvasResume(owner!, target, cached)
        } catch (error) {
          if (explicit || !target || !isResumeNotFoundError(error)) throw error
          if (target === current && !signal.aborted)
            useCurrentResumeStore.getState().clearCurrentResume()
        }
      }

      return null
    },
  })

  useEffect(() => {
    if (enabled && data !== undefined)
      useAssistantStore.getState().setPreviewResumeId(data?.id ?? null)
  }, [enabled, data])

  const resume = isResumeNotFoundError(error) ? undefined : data

  const status =
    error && !resume
      ? 'error'
      : resume === undefined
        ? 'loading'
        : resume
          ? 'idle'
          : 'empty'

  return {
    status,
    resume,
    refreshFailed: Boolean(error && resume),
  }
}
