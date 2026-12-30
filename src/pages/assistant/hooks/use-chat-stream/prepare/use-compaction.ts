import { loadRunSources } from '@/modules/assistant/flows/run-sources'
import { useCallback } from 'react'
import { toast } from 'sonner'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import { resolveSubmissionScope } from '../../../store/source-scope'
import { executeAssistantRun } from '@/modules/assistant/flows/tools/assistant-run'
import { prepareConversationContext } from '@/modules/assistant/flows/conversation'
import { QuotaExceededError } from '@/modules/model/contracts/quota'
import { refetchAiQuota } from '@/modules/model/store/ai-quota'
import { openUpgradeDialog } from '@/modules/model/store/upgrade-dialog'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'
import useAssistantStore from '@/modules/assistant/store'

export function useCompaction(drainQueue: () => Promise<void>) {
  const compactContext = useCallback(() => {
    const state = useAssistantStore.getState()
    const ownerId = useUserStore.getState().currentUser?.id
    const conversationId = state.activeConversationId
    const targetResumeId = resolveActiveResumeId()

    if (
      !ownerId ||
      !conversationId ||
      state.abortController ||
      state.loadingMessages ||
      state.initializing ||
      state.bootstrapError ||
      state.queuedMessages.length ||
      state.pendingConfirm
    )
      return false

    const sources = resolveSubmissionScope(
      {
        ownerId,
        conversationId,
      },
      state.composerReferences,
      state.messages,
    )

    if (!sources) return false

    const viewVersion = state.conversationViewVersion

    executeAssistantRun(
      {
        ownerId,
        conversationId,
        submissionId: crypto.randomUUID(),
        targetResumeId,
      },
      async ({ controller }) => {
        useAssistantStore.setState({ runPhase: 'compacting' })

        try {
          const { sources: runSources } = await loadRunSources(
            sources,
            conversationId,
            controller.signal,
          )

          const result = await prepareConversationContext(
            conversationId,
            controller.signal,
            {
              resumeId: targetResumeId,
              sources: runSources,
              forceCompaction: true,
            },
          )

          if (controller.signal.aborted) return

          if (result.summary) {
            useAssistantStore.setState({
              contextCompaction: {
                conversationId,
                viewVersion,
                messageCount: result.compactedMessageCount,
              },
            })

            if (result.compactedMessageCount) toast.success('上下文已压缩')
            else toast.info('较早对话已压缩，无需再次整理')
          } else toast.info('还没有需要压缩的较早对话，最近 4 轮会完整保留')
        } catch (error) {
          if (controller.signal.aborted) return

          if (error instanceof QuotaExceededError) openUpgradeDialog()
          else
            toast.error('上下文压缩失败，原消息仍保留', {
              description: getErrorMessage(error),
            })
        } finally {
          refetchAiQuota()
        }
      },
    ).finally(() => {
      if (!useAssistantStore.getState().queuePaused) drainQueue()
    })

    return true
  }, [drainQueue])

  return compactContext
}
