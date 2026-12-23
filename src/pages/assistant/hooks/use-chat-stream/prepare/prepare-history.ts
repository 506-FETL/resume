import type { AssistantSendTurn, HistoryRewrite, SendLifecycle } from '../types'
import { messageText } from '../response/messages'
import {
  captureMessageBranch,
  requireUnchangedBranch,
} from '@/modules/assistant/domain/message-branch'
import { toast } from 'sonner'
import {
  createUserParts,
  getUserReferences,
} from '@/modules/assistant/application/references'
import { freezeSourceScope } from '../../../store/source-scope'
import type { AssistantRun } from '@/flows/assistant/tools/assistant-run'
import { listMessages } from '@/composition/assistant/history'
import { insertMessage } from '@/composition/assistant/conversations'
import useUserStore from '@/store/user'
import { getErrorMessage } from '@/utils/error'
import useAssistantStore, { cancelActiveAssistantRun } from '../../../store'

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
  const { localUser } = turn
  let { trimmed, references, frozenSources, userParts } = turn
  let identityChanged = false

  const unsubscribe = useUserStore.subscribe((state) => {
    if (state.currentUser?.id !== initialUserId) {
      identityChanged = true

      if (useAssistantStore.getState().abortController === controller)
        cancelActiveAssistantRun()
    }
  })

  try {
    let boundaryMessage = rewrite.boundary
    let history = initialState.messages
    let hasMore = initialState.hasMoreMessages

    // 页首只有回答时，只补读与其相邻的原提问。若还有未显示的回答，
    // 先让用户看到它们，不可把后来读取的整页都纳入删除范围。
    const missingQuestion = boundaryMessage.role === 'assistant'

    let branch = requireUnchangedBranch(
      history,
      missingQuestion ? (history[0] ?? boundaryMessage) : boundaryMessage,
      rewrite.expected,
    )

    if (missingQuestion) {
      const page = await listMessages(initialConversationId, {
        before: history[0],
        limit: 1,
        signal: controller.signal,
      })

      if (!ownsCurrentRun(initialConversationId)) {
        finishConversationRun()

        return null
      }

      const user = page.messages[0]

      if (
        !user ||
        user.role !== 'user' ||
        (boundaryMessage.replyTo && boundaryMessage.replyTo !== user.id)
      )
        throw new Error('请先加载更早的对话并核对原提问。')

      history = [user, ...history]
      hasMore = page.hasMore
      boundaryMessage = user
      branch = [...captureMessageBranch([user], user), ...branch]
      trimmed = messageText(user).trim()
      references = getUserReferences(user.parts)
      frozenSources = freezeSourceScope(
        user.parts.find((part) => part.type === 'source-scope')?.sources ?? [],
        references,
      )
      userParts = [
        ...createUserParts(trimmed, references),
        {
          type: 'source-scope',
          sources: frozenSources,
          targetResumeId: execution.targetResumeId,
        },
      ]
      localUser.parts = userParts
    }

    if (!trimmed && !references.length)
      throw new Error('用户消息为空，无法重新生成')

    const saved = await insertMessage(
      initialConversationId,
      { id: execution.submissionId, role: 'user', parts: userParts, branch },
      (owner) =>
        owner === initialUserId && ownsCurrentRun(initialConversationId),
    )

    const state = useAssistantStore.getState()

    const sameView =
      state.activeConversationId === initialConversationId &&
      state.conversationViewVersion === initialState.conversationViewVersion &&
      !identityChanged &&
      useUserStore.getState().currentUser?.id === initialUserId

    const canSend = ownsCurrentRun(initialConversationId) && sameView

    if (sameView) {
      const kept = history.slice(
        0,
        history.findIndex((message) => message.id === boundaryMessage.id),
      )

      useAssistantStore.setState({
        // 停止生成只取消后续模型请求，已提交的用户消息仍然存在。
        messages: [...kept, saved],
        hasMoreMessages: hasMore,
        // 继续从保留的最早一条向前翻页。
        oldestMessageCursor: {
          createdAt: (kept[0] ?? saved).createdAt,
          id: (kept[0] ?? saved).id,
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

  return { trimmed, references, frozenSources, userParts, localUser }
}
