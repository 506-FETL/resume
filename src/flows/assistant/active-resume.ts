import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { updateConversation } from '@/composition/assistant/conversations'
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
  isOffline: isOfflineResumeId,
  bind: (id, expected, resumeId) =>
    updateConversation(id, { kind: 'bind', expected, resumeId }),
  persistBinding: (conversation) =>
    useAssistantStore.getState().upsertConversation(conversation, 'binding'),
})
