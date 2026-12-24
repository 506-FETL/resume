import { createUserContextReader } from '@/modules/assistant/application/agent/context/build-context'
import { getCurrentUser } from '@/modules/identity/public/session'
import {
  readResumeOverview,
  readJobOverview,
} from '@/composition/assistant/account-overview'
import { resolveActiveResumeId } from './active-resume'

export type { UserContext } from '@/modules/assistant/application/agent/context/build-context'

export const buildUserContext = createUserContextReader({
  today: () => new Date().toLocaleDateString('zh-CN'),
  getCurrentUser,
  readResumeOverview,
  readJobOverview,
  resolveActiveResumeId,
})
