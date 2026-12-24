import type { CommentAccessContext } from '@/modules/review/contracts/protocol'
import type {
  CommentClient,
  CommentUpdates,
} from '@/modules/review/contracts/session'
import type { ResumeCommentStore } from '@/modules/review/ui/store/types.ts'

export interface UseCommentRealtimeOptions {
  client: CommentClient
  createUpdates: () => CommentUpdates
  store: ResumeCommentStore
  enabled: boolean
  refreshAccess?: () => Promise<CommentAccessContext>
  onAccessInvalidated?: (reason: 'stale_release' | 'share_unavailable') => void
  accessIdentityKey: string
}
