import { createConversationReader } from '@/modules/assistant/application/agent/context/conversation-context'
import { resolveActiveResumeId } from './active-resume'
import { isOfflineResumeId } from '@/modules/resume/domain/identity'
import { getExperienceRelations } from '@/modules/experience/adapters/remote/api'
import { listMessages } from '@/modules/assistant/adapters/supabase/messages'
import {
  readContextCheckpoint,
  saveContextCheckpoint,
} from '@/modules/assistant/adapters/supabase/context'
import { requestLLM } from '@/flows/model/client'

export const { readConversationSources, prepareConversationContext } =
  createConversationReader({
    resolveActiveResumeId,
    isOfflineResumeId,
    getExperienceRelations,
    listMessages,
    readContextCheckpoint,
    saveContextCheckpoint,
    request: requestLLM,
  })
