import { getThread } from '@/modules/assistant/application/conversation-history'
import { executeSend } from './send/execute-send'
import type {
  AiMessage,
  AiUserReference,
} from '@/modules/assistant/contracts/types'
import { messageText } from '@/modules/assistant/domain/message-branch'
import { useCallback } from 'react'
import { toast } from 'sonner'
import { createSkillReferences } from '@/modules/assistant/skills/references'
import {
  getUserReferences,
  uniqueReferences,
} from '@/modules/assistant/application/references'
import type { AssistantSubmission } from '@/modules/assistant/store/slices/composer-slice'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import { peekSourceScope } from '../../store/source-scope'
import { freezeSourceScope } from '@/modules/assistant/domain/source-scope'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'
import useAssistantStore from '@/modules/assistant/store'

export function useHistoryActions(drainQueue: () => Promise<void>) {
  const runHistory = useCallback(
    (
      text: string,
      references: AiUserReference[],
      boundary: AiMessage,
      historicalScope = true,
      editLast?: string,
    ) => {
      const state = useAssistantStore.getState()
      const ownerId = useUserStore.getState().currentUser?.id

      if (
        state.abortController ||
        state.pendingConversationId !== null ||
        !ownerId ||
        !state.activeConversationId
      )
        return

      const targetResumeId = resolveActiveResumeId()

      const savedScope = boundary.parts.find(
        (part) => part.type === 'source-scope',
      )

      const explicitSources = freezeSourceScope([], references)

      const sources = historicalScope
        ? (savedScope?.sources ?? explicitSources)
        : explicitSources.length
          ? explicitSources
          : peekSourceScope({
              ownerId,
              conversationId: state.activeConversationId,
            })

      if (!sources) {
        toast.error('资料范围尚未读取完成，请稍后再试。')

        return
      }

      const submission: AssistantSubmission = {
        id: crypto.randomUUID(),
        ownerId,
        conversationId: state.activeConversationId,
        text,
        references,
        thinking: state.deepThinking,
        createdAt: new Date().toISOString(),
        targetResumeId,
        sources: freezeSourceScope(sources, references),
      }

      const expectedLast =
        editLast ?? getThread(state.activeConversationId).messages.at(-1)?.id

      if (expectedLast)
        executeSend(submission, { boundary, expectedLast }).finally(drainQueue)
    },
    [drainQueue],
  )

  const regenerateFrom = useCallback(
    (messageId?: string) => {
      const { messages } = getThread(
        useAssistantStore.getState().activeConversationId,
      )

      const end = messageId
        ? messages.findIndex((message) => message.id === messageId)
        : messages.length - 1

      if (end < 0) return

      const question = messages
        .slice(0, end + 1)
        .reverse()
        .find((message) => message.role === 'user')

      if (question)
        runHistory(
          messageText(question).trim(),
          getUserReferences(question.parts),
          question,
        )
      else runHistory('', [], messages[end])
    },
    [runHistory],
  )

  const editUserMessageAndRerun = useCallback(
    (
      id: string,
      text: string,
      selected: AiUserReference[],
      editLast: string,
    ) => {
      const question = getThread(
        useAssistantStore.getState().activeConversationId,
      ).messages.find((row) => row.id === id && row.role === 'user')

      if (!question || (!text.trim() && !selected.length)) return

      try {
        const references = uniqueReferences([
          ...selected,
          ...createSkillReferences(text.trim()),
        ])

        runHistory(text.trim(), references, question, false, editLast)
      } catch (error) {
        toast.error('无法调用技能', { description: getErrorMessage(error) })
      }
    },
    [runHistory],
  )

  return {
    retryLast: () => regenerateFrom(),
    regenerateFrom,
    editUserMessageAndRerun,
  }
}
