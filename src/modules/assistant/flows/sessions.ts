import useAssistantStore from '@/modules/assistant/store'
import {
  installComposerSessions,
  updateConversationDraft as updateDraft,
} from '@/modules/assistant/store/sessions/composer-sessions'
import { createConversationStorage } from '@/modules/assistant/store/sessions/storage'
import useUserStore from '@/store/user'

export {
  default,
  cancelActiveAssistantRun,
  type AssistantStore,
  type TokenUsage,
} from '@/modules/assistant/store'

export {
  getAssistantAccountGeneration,
  getDraftRecoveryEpoch,
  reserveNewConversationDraft,
} from '@/modules/assistant/store/sessions/composer-sessions'

export {
  readStoredBoolean,
  writeStoredBoolean,
} from '@/modules/assistant/store/sessions/storage'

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
