import type { ReactNode } from 'react'
import type { ResumeCommentClient } from '@/modules/review/adapters/api/client.ts'
import type { createResumeCommentStore } from '@/modules/review/ui/store/create-store.ts'

export interface ResumeCommentContextValue {
  client: ResumeCommentClient
  store: ReturnType<typeof createResumeCommentStore>
  beforeWrite?: () => Promise<void>
  invalidateAccess?: (reason: 'stale_release' | 'share_unavailable') => void
  panelHeaderContent?: ReactNode
}
