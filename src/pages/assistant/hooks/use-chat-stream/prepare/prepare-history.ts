import type { AssistantSendTurn, HistoryRewrite, SendLifecycle } from '../types'
import { rewriteHistory } from '@/modules/assistant/application/run/rewrite'
import { checkRewriteSources } from '@/modules/assistant/flows/run-sources'
import { toast } from 'sonner'
import type { AssistantRun } from '@/modules/assistant/flows/tools/assistant-run'
import {
  listMessages,
  insertMessage,
} from '@/modules/assistant/application/conversations-service'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'
import useAssistantStore, {
  cancelActiveAssistantRun,
} from '@/modules/assistant/store'

export async function prepareSendHistory(
  rewrite: HistoryRewrite,
  initialState: ReturnType<typeof useAssistantStore.getState>,
  execution: AssistantRun,
  lifecycle: SendLifecycle,
  turn: AssistantSendTurn,
) {
  const initialConversationId = initialState.activeConversationId!
  const initialUserId = execution.ownerId
  const controller = execution.controller
  const { ownsCurrentRun, finishConversationRun } = lifecycle
  let identityChanged = false

  const unsubscribe = useUserStore.subscribe((state) => {
    if (state.currentUser?.id !== initialUserId) {
      identityChanged = true

      if (useAssistantStore.getState().abortController === controller)
        cancelActiveAssistantRun()
    }
  })

  try {
    const result = await rewriteHistory(
      {
        rewrite,
        turn,
        messages: initialState.messages,
        hasMore: initialState.hasMoreMessages,
        conversationId: initialConversationId,
        ownerId: initialUserId,
        targetResumeId: execution.targetResumeId,
        submissionId: execution.submissionId,
        signal: controller.signal,
        current: () => ownsCurrentRun(initialConversationId),
      },
      {
        read: listMessages,
        checkSources: checkRewriteSources,
        replace: insertMessage,
      },
    )

    if (!result) {
      finishConversationRun()

      return null
    }

    const state = useAssistantStore.getState()

    const sameView =
      state.activeConversationId === initialConversationId &&
      state.conversationViewVersion === initialState.conversationViewVersion &&
      !identityChanged &&
      useUserStore.getState().currentUser?.id === initialUserId

    const canSend = ownsCurrentRun(initialConversationId) && sameView

    if (sameView) {
      const first = result.messages[0]

      useAssistantStore.setState({
        // 停止生成只取消后续模型请求，已提交的用户消息仍然存在。
        messages: result.messages,
        hasMoreMessages: result.hasMore,
        // 继续从保留的最早一条向前翻页。
        oldestMessageCursor: {
          createdAt: first.createdAt,
          id: first.id,
        },
        targetMessageId: null,
      })
    }
    if (!canSend) {
      if (state.abortController === controller)
        useAssistantStore.setState({ streaming: false, abortController: null })

      finishConversationRun()

      return null
    }

    return result.turn
  } catch (error) {
    if (ownsCurrentRun(initialConversationId)) {
      useAssistantStore.setState({
        streaming: false,
        abortController: null,
      })

      toast.error('未能确认重新生成，请先保留输入', {
        description: getErrorMessage(error),
      })
    }

    finishConversationRun()

    return null
  } finally {
    unsubscribe()
  }
}
