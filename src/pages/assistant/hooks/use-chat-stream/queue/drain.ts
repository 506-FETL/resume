import useUserStore from '@/modules/identity/store'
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
      state.loadingMessages ||
      next.ownerId !== useUserStore.getState().currentUser?.id ||
      next.conversationId !== state.activeConversationId
    )
      return

    useAssistantStore.setState({ queuedMessages: rest })
    await executeSend(next)
  }
}
