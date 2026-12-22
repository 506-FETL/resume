import { executeSend } from './execute-send'
import type {
  AiMessage,
  AiUserReference,
} from '@/modules/assistant/contracts/types'
import { useCallback } from 'react'
import type { AssistantSubmission } from '@/store/assistant/slices/composer-slice'
import { resolveActiveResumeId } from '@/flows/assistant/active-resume'
import { executeAssistantRun } from '@/flows/assistant/tools/assistant-run'
import {
  getDraftRecoveryEpoch,
  getAssistantAccountGeneration,
} from '@/flows/assistant/sessions'
import useUserStore from '@/store/user'
import useAssistantStore from '../../../store'

export function useRunSend() {
  const runSend = useCallback(
    (
      text: string,
      references: AiUserReference[] = [],
      boundary?: AiMessage,
      submission?: AssistantSubmission,
    ) => {
      const state = useAssistantStore.getState()
      const ownerId = useUserStore.getState().currentUser?.id

      if (!ownerId) return Promise.resolve('paused' as const)

      return executeAssistantRun(
        {
          ownerId,
          recoveryEpoch: getDraftRecoveryEpoch(ownerId),
          accountGeneration: getAssistantAccountGeneration(),
          conversationId: state.activeConversationId,
          submissionId: submission?.id ?? crypto.randomUUID(),
          targetResumeId: submission
            ? submission.targetResumeId
            : resolveActiveResumeId(),
        },
        (run) => executeSend(text, references, boundary, submission, run),
      )
    },
    [],
  )

  return runSend
}
