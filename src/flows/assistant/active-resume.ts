import { createActiveResume } from '@/modules/assistant/application/active-resume'
import useAssistantStore from '@/flows/assistant/sessions'

export const {
  activeConversationId,
  setConversationResume,
  resolveActiveResumeId,
} = createActiveResume({
  activeId: () => useAssistantStore.getState().activeConversationId,
  find: (id) =>
    useAssistantStore.getState().conversations.find((item) => item.id === id),
  persistBinding: (conversation) =>
    useAssistantStore.getState().upsertConversation(conversation),
})
