import type { HistoryRewrite } from '../types'
import { executeSend } from './execute-send'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import { useCallback } from 'react'
import type { AssistantSubmission } from '@/modules/assistant/store/slices/composer-slice'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import { executeAssistantRun } from '@/modules/assistant/flows/tools/assistant-run'
import {
  getDraftRecoveryEpoch,
  getAssistantAccountGeneration,
} from '@/modules/assistant/store'
import useUserStore from '@/modules/identity/store'
import useAssistantStore from '@/modules/assistant/store'

export function useRunSend() {
  const runSend = useCallback(
    (
      text: string,
      references: AiUserReference[] = [],
      rewrite?: HistoryRewrite,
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
        (run) => executeSend(text, references, rewrite, submission, run),
      )
    },
    [],
  )

  return runSend
}
