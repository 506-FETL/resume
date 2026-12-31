import type { ReactNode } from 'react'
import type { CommentClient } from '@/modules/review/contracts/session'
import type { createResumeCommentStore } from '@/modules/review/ui/store/create-store'

export interface ResumeCommentContextValue {
  client: CommentClient
  loadError?: string
  refreshThreads: () => Promise<void>
  prepareActor: () => Promise<void>
  store: ReturnType<typeof createResumeCommentStore>
  beforeWrite?: () => Promise<void>
  invalidateAccess?: (reason: 'stale_release' | 'share_unavailable') => void
  panelHeaderContent?: ReactNode
}
