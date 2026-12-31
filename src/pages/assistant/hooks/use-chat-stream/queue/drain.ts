import useAssistantStore from '@/modules/assistant/store'
import { executeSend } from '../send/execute-send'

export async function drainQueue() {
  while (true) {
    const state = useAssistantStore.getState()
    const [next, ...rest] = state.queuedMessages

    if (
      !next ||
      state.queuePaused ||
      state.abortController ||
      state.pendingConversationId !== null ||
      next.conversationId !== state.activeConversationId
    )
      return

    useAssistantStore.setState({ queuedMessages: rest })
    await executeSend(next)
  }
}
