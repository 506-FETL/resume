import { getThread } from '@/modules/assistant/application/conversation-history'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import { useCallback } from 'react'
import { toast } from 'sonner'
import { createSkillReferences } from '@/modules/assistant/skills/references'
import { uniqueReferences } from '@/modules/assistant/application/references'
import type { AssistantSubmission } from '@/modules/assistant/store/slices/composer-slice'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import { resolveSubmissionScope } from '../../../store/source-scope'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'
import useAssistantStore from '@/modules/assistant/store'

export function useSendActions(drainQueue: () => Promise<void>) {
  const sendMessage = useCallback(
    (
      text: string,
      selected: AiUserReference[] = [],
      mode: 'queue' | 'interrupt' | 'feedback' = 'feedback',
    ): boolean => {
      const state = useAssistantStore.getState()
      const ownerId = useUserStore.getState().currentUser?.id

      if (
        !ownerId ||
        state.pendingConversationId !== null ||
        state.bootstrapError
      )
        return false
      if (state.composerUploadCount) {
        toast.info('请先等文件上传完成，或重试、移除未完成的文件。')

        return false
      }

      try {
        const references = uniqueReferences([
          ...selected,
          ...createSkillReferences(text),
        ])

        const trimmed = text.trim()

        if (!trimmed && !references.length) return false

        const targetResumeId = resolveActiveResumeId()

        const scope = resolveSubmissionScope(
          {
            ownerId,
            conversationId: state.activeConversationId,
          },
          references,
          getThread(state.activeConversationId).messages,
        )

        if (
          !scope &&
          references.some(
            (ref) => ref.type === 'reference' && ref.kind === 'experience',
          )
        ) {
          toast.error('资料范围尚未读取完成，请稍后再发送。')

          return false
        }

        const pending = state.pendingConfirm
        const revising = pending?.status === 'pending' && mode === 'feedback'

        const submission: AssistantSubmission = {
          id: crypto.randomUUID(),
          ownerId,
          conversationId: state.activeConversationId,
          text: trimmed,
          references,
          thinking: state.deepThinking,
          targetResumeId,
          sources: scope,
          createdAt: new Date().toISOString(),
          ...(revising ? { proposalId: pending.id } : {}),
        }

        if (revising && !trimmed) return false
        if (revising)
          pending.resolve({
            kind: 'revise',
            feedback: trimmed,
            proposalId: pending.id,
          })

        const interrupt = mode === 'interrupt' || Boolean(revising)

        useAssistantStore.setState((current) => ({
          queuedMessages: interrupt
            ? [submission, ...current.queuedMessages]
            : [...current.queuedMessages, submission],
          queuePaused: false,
        }))

        if (interrupt && state.abortController) {
          state.abortController?.abort()
          useAssistantStore.setState({ runPhase: 'settling' })
        }

        drainQueue()

        return true
      } catch (error) {
        toast.error('无法发送消息', { description: getErrorMessage(error) })

        return false
      }
    },
    [drainQueue],
  )

  const reviseConfirmation = useCallback(() => {
    const state = useAssistantStore.getState()

    const sent = sendMessage(
      state.confirmationFeedback,
      state.composerReferences,
      'feedback',
    )

    if (sent)
      useAssistantStore.setState({
        confirmationFeedback: '',
        composerReferences: [],
        composerSkillIds: [],
      })

    return sent
  }, [sendMessage])

  return { sendMessage, reviseConfirmation }
}
