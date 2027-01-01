import { getThread } from '@/modules/assistant/application/conversation-history'
import {
  replayRecordedEdits,
  type RecordedEdit,
} from '@/modules/assistant/application/run/change-history'
import { applyResumeFieldToDocument } from '@/modules/resume/store'
import { recordAppliedAiEvidence } from '@/modules/optimization/adapters/evidence-service'
import useUserStore from '@/modules/identity/store'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import { updateMessage } from '@/modules/assistant/application/conversations-service'
import {
  executeAssistantRun,
  type AssistantRun,
} from '@/modules/assistant/flows/tools/assistant-run'
import useAssistantStore from '@/modules/assistant/store'

export function replayChanges(
  run: AssistantRun,
  edits: RecordedEdit[],
  undo: boolean,
) {
  const { ownerId, conversationId } = run

  return replayRecordedEdits(edits, undo, {
    messages() {
      const state = useAssistantStore.getState()

      if (
        run.controller.signal.aborted ||
        state.activeConversationId !== conversationId
      )
        throw new Error('会话已切换或操作已停止，请核对变更记录。')

      return getThread(conversationId).messages.filter(
        (message) =>
          message.userId === ownerId &&
          message.conversationId === conversationId,
      )
    },
    apply: applyResumeFieldToDocument,
    recordEvidence: (id, key, next, expected) =>
      recordAppliedAiEvidence(id, ownerId, key, next, expected),
    async save(message) {
      const saved = await updateMessage(message)

      if (useAssistantStore.getState().activeConversationId === conversationId)
        useAssistantStore.getState().replaceMessage(saved.id, saved)

      return true
    },
  })
}

export async function runCanvasWrite(
  work: (run: AssistantRun) => Promise<void>,
  targetResumeId = useAssistantStore.getState().previewResumeId ??
    resolveActiveResumeId(),
): Promise<void> {
  const state = useAssistantStore.getState()
  const ownerId = useUserStore.getState().currentUser?.id

  if (!ownerId || state.abortController) return

  await executeAssistantRun(
    {
      ownerId,
      conversationId: state.activeConversationId,
      submissionId: crypto.randomUUID(),
      targetResumeId,
    },
    (run) => {
      useAssistantStore.setState({ runPhase: 'applying' })

      return work(run)
    },
  )
}
