import { createConversationReader } from '@/modules/assistant/application/agent/context/conversation-context'
import { resolveActiveResumeId } from './active-resume'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getExperienceRelations } from '@/composition/experience/relations'
import { listMessages } from '@/composition/assistant/history'
import {
  readContextCheckpoint,
  saveContextCheckpoint,
} from '@/composition/assistant/conversations'
import { requestLLM } from '@/flows/model/client'

export const { readConversationSources, prepareConversationContext } =
  createConversationReader({
    now: () => performance.now(),
    resolveActiveResumeId,
    isOfflineResumeId,
    getExperienceRelations,
    listMessages,
    readContextCheckpoint,
    saveContextCheckpoint,
    request: requestLLM,
  })
