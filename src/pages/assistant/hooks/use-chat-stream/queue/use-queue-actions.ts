import { useCallback } from 'react'
import useAssistantStore from '@/modules/assistant/store'

export function useQueueActions(drainQueue: () => Promise<void>) {
  const resumeQueue = useCallback(() => {
    useAssistantStore.setState({ queuePaused: false })
    drainQueue()
  }, [drainQueue])

  const sendQueuedNow = useCallback(
    (id: string) => {
      const state = useAssistantStore.getState()
      const item = state.queuedMessages.find((message) => message.id === id)

      if (!item) return

      useAssistantStore.setState({
        queuedMessages: [
          item,
          ...state.queuedMessages.filter((message) => message.id !== id),
        ],
        queuePaused: false,
      })

      if (state.abortController) {
        state.abortController?.abort()
        useAssistantStore.setState({ runPhase: 'settling' })
      }

      drainQueue()
    },
    [drainQueue],
  )

  return { resumeQueue, sendQueuedNow }
}
