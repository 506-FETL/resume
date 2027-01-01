import { drainQueue } from './queue/drain'
import { cancelActiveAssistantRun } from '@/modules/assistant/store'
import { useSendActions } from './send/use-send-actions'
import { useQueueActions } from './queue/use-queue-actions'
import { useHistoryActions } from './use-history-actions'

export function useChatStream() {
  const { sendMessage, reviseConfirmation } = useSendActions(drainQueue)
  const { resumeQueue, sendQueuedNow } = useQueueActions(drainQueue)

  const { retryLast, regenerateFrom, editUserMessageAndRerun } =
    useHistoryActions(drainQueue)

  return {
    sendMessage,
    resumeQueue,
    sendQueuedNow,
    reviseConfirmation,
    retryLast,
    regenerateFrom,
    editUserMessageAndRerun,
    stopStreaming: cancelActiveAssistantRun,
  }
}
