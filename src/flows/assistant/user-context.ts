import { createUserContextReader } from '@/modules/assistant/application/agent/context/build-context'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'
import {
  readResumeOverview,
  readJobOverview,
} from '@/modules/assistant/adapters/account-overview'
import { resolveActiveResumeId } from './active-resume'

export type { UserContext } from '@/modules/assistant/application/agent/context/build-context'

export const buildUserContext = createUserContextReader({
  getCurrentUser,
  readResumeOverview,
  readJobOverview,
  resolveActiveResumeId,
})
