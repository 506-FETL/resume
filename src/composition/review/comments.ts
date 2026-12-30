import {
  attachStoredAnonymousCommentIdentity,
  ensureAnonymousCommentIdentity,
} from '@/modules/review/adapters/api/anonymous-identity'
import { ResumeCommentClient } from '@/modules/review/adapters/api/client'
import { ResumeCommentRealtimeSubscription } from '@/modules/review/adapters/api/realtime'
import { bindCommentAccess } from '@/modules/review/application/access'
import type { CommentAccessContext } from '@/modules/review/contracts/protocol'
import type {
  CommentClient,
  CommentUpdates,
} from '@/modules/review/contracts/session'
import { bindOwnerDocumentSync } from '@/modules/review/application/working-document'

interface CommentSession {
  client: CommentClient
  updateAccess(access: CommentAccessContext): void
  prepareActor(): Promise<void>
  createUpdates(): CommentUpdates
}

export function createCommentSession(
  access: CommentAccessContext,
): CommentSession {
  const client = new ResumeCommentClient(access)

  const { updateAccess, prepareActor } = bindCommentAccess(client, {
    restore: (versionId) =>
      attachStoredAnonymousCommentIdentity(client, versionId),
    ensure: (versionId) => ensureAnonymousCommentIdentity(client, versionId),
  })

  return {
    client,
    updateAccess,
    prepareActor,
    createUpdates: () => new ResumeCommentRealtimeSubscription(client),
  }
}

export const syncOwnerWorkingDocument = bindOwnerDocumentSync(
  (resumeId) => new ResumeCommentClient({ kind: 'owner', resumeId }),
)
