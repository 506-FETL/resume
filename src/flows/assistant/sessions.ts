import useAssistantStore from '@/store/assistant'
import {
  installComposerSessions,
  updateConversationDraft as updateDraft,
} from '@/store/assistant/sessions/composer-sessions'
import { createConversationStorage } from '@/store/assistant/sessions/storage'
import useUserStore from '@/store/user'

export {
  default,
  cancelActiveAssistantRun,
  type AssistantStore,
  type TokenUsage,
} from '@/store/assistant'

export {
  getAssistantAccountGeneration,
  getDraftRecoveryEpoch,
  reserveNewConversationDraft,
} from '@/store/assistant/sessions/composer-sessions'

export {
  readStoredBoolean,
  writeStoredBoolean,
} from '@/store/assistant/sessions/storage'

const currentOwner = () => useUserStore.getState().currentUser?.id

const dispose = installComposerSessions(
  useAssistantStore,
  currentOwner() ?? null,
  (listener) =>
    useUserStore.subscribe((state) =>
      listener(state.currentUser?.id ?? null, state.authStatus === 'anonymous'),
    ),
)

if (import.meta.hot) import.meta.hot.dispose(dispose)

export const updateConversationDraft = updateDraft.bind(null, currentOwner)

export const {
  readLastConversationId,
  writeLastConversationId,
  clearLastConversationId,
} = createConversationStorage(currentOwner)
