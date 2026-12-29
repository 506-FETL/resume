import { useCallback } from 'react'
import { cancelActiveAssistantRun } from '@/modules/assistant/store'
import { interruption } from './response/interruption'
import { useRunSend } from './send/use-run-send'
import { useQueueDrain } from './queue/use-queue-drain'
import { useSendActions } from './send/use-send-actions'
import { useCompaction } from './prepare/use-compaction'
import { useQueueActions } from './queue/use-queue-actions'
import { useHistoryActions } from './use-history-actions'

export function useChatStream() {
  const runSend = useRunSend()
  const drainQueue = useQueueDrain(runSend)
  const { sendMessage, reviseConfirmation } = useSendActions(drainQueue)
  const compactContext = useCompaction(drainQueue)
  const { resumeQueue, sendQueuedNow } = useQueueActions(drainQueue)

  const { retryLast, regenerateFrom, editUserMessageAndRerun } =
    useHistoryActions(runSend, drainQueue)

  const stopStreaming = useCallback(() => {
    interruption.continueAfterInterruption = false
    cancelActiveAssistantRun()
  }, [])

  return {
    sendMessage,
    compactContext,
    resumeQueue,
    sendQueuedNow,
    reviseConfirmation,
    retryLast,
    regenerateFrom,
    editUserMessageAndRerun,
    stopStreaming,
  }
}
