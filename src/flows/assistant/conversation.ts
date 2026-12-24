import { createConversationReader } from '@/modules/assistant/application/agent/context/conversation-context'
import { resolveActiveResumeId } from './active-resume'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getExperienceRelations } from '@/modules/experience/public/sources'
import {
  listMessages,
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
