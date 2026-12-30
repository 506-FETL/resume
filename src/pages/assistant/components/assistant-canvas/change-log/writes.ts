import {
  replayRecordedEdits,
  type RecordedEdit,
} from '@/modules/assistant/application/run/change-history'
import { writeField } from '@/modules/assistant/flows/tools/document-actions'
import { recordAppliedAiEvidence } from '@/modules/optimization/adapters/evidence-service'
import { getAssistantAccountGeneration } from '@/modules/assistant/store'
import useUserStore from '@/modules/identity/store'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import { persistAssistantMessageUpdate } from '../../../runtime/message-persistence'
import {
  assistantRunner,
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
        useUserStore.getState().currentUser?.id !== ownerId ||
        getAssistantAccountGeneration() !== run.accountGeneration ||
        state.activeConversationId !== conversationId
      )
        throw new Error('会话已切换或操作已停止，请核对变更记录。')

      return state.messages.filter(
        (message) =>
          message.userId === ownerId &&
          message.conversationId === conversationId,
      )
    },
    apply: writeField,
    recordEvidence: (id, key, next, expected) =>
      recordAppliedAiEvidence(id, ownerId, key, next, expected),
    save: (message, basis) =>
      persistAssistantMessageUpdate(message, basis, run.accountGeneration),
  })
}

export async function runCanvasWrite(
  work: (run: AssistantRun) => Promise<void>,
  targetResumeId = useAssistantStore.getState().previewResumeId ??
    resolveActiveResumeId(),
): Promise<void> {
  const state = useAssistantStore.getState()
  const ownerId = useUserStore.getState().currentUser?.id

  if (
    assistantRunner.busy ||
    !ownerId ||
    state.pendingAssistantWrite ||
    state.pendingMessageUpdates.length
  )
    return

  await assistantRunner.start(() =>
    executeAssistantRun(
      {
        ownerId,
        accountGeneration: getAssistantAccountGeneration(),
        conversationId: state.activeConversationId,
        submissionId: crypto.randomUUID(),
        targetResumeId,
      },
      async (run) => {
        if (
          useUserStore.getState().currentUser?.id !== ownerId ||
          useAssistantStore.getState().activeConversationId !==
            state.activeConversationId
        )
          return

        useAssistantStore.setState({
          runPhase: 'applying',
          abortController: run.controller,
        })

        try {
          await work(run)
        } finally {
          if (
            useAssistantStore.getState().abortController === run.controller ||
            !useAssistantStore.getState().abortController
          )
            useAssistantStore.setState({
              runPhase: 'idle',
              abortController: null,
            })
        }
      },
    ),
  )
}
