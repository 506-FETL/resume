import { createUserContextReader } from '@/modules/assistant/application/agent/context/build-context'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import {
  readResumeOverview,
  readJobOverview,
} from '@/modules/assistant/application/account-overview-service'
import { resolveActiveResumeId } from './active-resume'

export type { UserContext } from '@/modules/assistant/application/agent/context/build-context'

export const buildUserContext = createUserContextReader({
  today: () => new Date().toLocaleDateString('zh-CN'),
  getCurrentUser,
  readResumeOverview,
  readJobOverview,
  resolveActiveResumeId,
})
