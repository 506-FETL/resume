import { createConversationReader } from '@/modules/assistant/application/agent/context/conversation-context'
import { resolveActiveResumeId } from './active-resume'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getExperienceRelations } from '@/modules/experience/adapters/remote/api'
import {
  listMessages,
  readContextCheckpoint,
  saveContextCheckpoint,
} from '@/modules/assistant/application/conversations-service'
import { requestLLM } from '@/modules/model/flows/client'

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
