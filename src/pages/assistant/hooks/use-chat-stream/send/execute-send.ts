import { backgroundFailure } from '@/lib/diagnostics'
import {
  insertMessage,
  listMessages,
} from '@/modules/assistant/application/conversations-service'
import { referenceLabel } from '@/modules/assistant/application/references'
import { prepareQuestion } from '@/modules/assistant/application/run/question'
import {
  rewriteHistory,
  type HistoryRewrite,
} from '@/modules/assistant/application/run/rewrite'
import { executeAssistantRun } from '@/modules/assistant/flows/tools/assistant-run'
import { checkRewriteSources } from '@/modules/assistant/flows/run-sources'
import useAssistantStore from '@/modules/assistant/store'
import type { AssistantSubmission } from '@/modules/assistant/store/slices/composer-slice'
import { getErrorMessage } from '@/utils/error'
import { toast } from 'sonner'
import { TextPart } from '../../../components/message-bubble/text-part'
import { CONVERSATION_TITLE_MAX_LEN } from '../../../const'
import { loadDefaultSources } from '../../../store/source-scope'
import { writeLastConversationId } from '../../../utils'
import { streamAssistantResponse } from '../response/stream-response'

export function executeSend(
  submission: AssistantSubmission,
  rewrite?: HistoryRewrite,
) {
  const {
    id,
    ownerId,
    conversationId,
    targetResumeId,
    text,
    references,
    thinking,
  } = submission

  return executeAssistantRun(
    { ownerId, conversationId, targetResumeId, submissionId: id },
    async (run) => {
      const { controller } = run

      const current = () =>
        useAssistantStore.getState().abortController === controller

      const state = useAssistantStore.getState()

      TextPart.preload().catch(backgroundFailure.script)

      import('@/modules/assistant/flows/tools/register').catch(
        backgroundFailure.script,
      )

      useAssistantStore.setState({
        streaming: true,
        pendingConfirm: null,
        runPhase: 'preparing',
        streamingParts: [],
        streamingUsage: null,
      })

      let turn

      try {
        const sources =
          submission.sources ??
          (await loadDefaultSources(submission, state.messages))

        controller.signal.throwIfAborted()

        turn = prepareQuestion(
          text,
          references,
          sources,
          targetResumeId,
          submission.proposalId,
        )

        if (rewrite && conversationId) {
          const result = await rewriteHistory(
            {
              rewrite,
              turn,
              messages: state.messages,
              hasMore: state.hasMoreMessages,
              conversationId,
              targetResumeId,
              submissionId: id,
              signal: controller.signal,
              current: () => !controller.signal.aborted,
            },
            {
              read: listMessages,
              checkSources: checkRewriteSources,
              replace: async (thread, message) =>
                (await insertMessage(thread, message)).message,
            },
          )

          if (!result || !current()) return

          turn = result.turn

          useAssistantStore.setState({
            messages: result.messages,
            hasMoreMessages: result.hasMore,
            oldestMessageCursor: result.messages[0],
            targetMessageId: null,
          })
        } else {
          const localId = 'local-' + id

          state.appendMessage({
            id: localId,
            conversationId: conversationId ?? '',
            userId: ownerId,
            role: 'user',
            parts: turn.userParts,
            createdAt: submission.createdAt,
          })

          const title =
            !state.messages.length && !state.hasMoreMessages
              ? (text || references.map(referenceLabel).join('、')).slice(
                  0,
                  CONVERSATION_TITLE_MAX_LEN,
                )
              : undefined

          const { message, conversation } = await insertMessage(
            conversationId,
            { id, role: 'user', parts: turn.userParts, title },
          )

          if (!current()) return

          run.conversationId = conversation.id
          state.replaceMessage(localId, message)
          state.upsertConversation(conversation)

          if (!conversationId) {
            state.setActiveConversationId(conversation.id)
            writeLastConversationId(conversation.id)
          }
        }
      } catch (error) {
        if (!current()) return
        if (!rewrite) {
          state.removeMessage('local-' + id)

          useAssistantStore.setState((s) => ({
            queuedMessages: [submission, ...s.queuedMessages],
            queuePaused: true,
          }))
        } else useAssistantStore.setState({ queuePaused: true })
        if (!controller.signal.aborted)
          toast.error(rewrite ? '重新生成失败' : '消息未发送，已保留在队列', {
            description: getErrorMessage(error),
          })

        return
      }

      if (!controller.signal.aborted)
        await streamAssistantResponse(run, turn, thinking)
    },
  )
}
