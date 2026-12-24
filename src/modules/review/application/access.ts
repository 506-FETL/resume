import { CommentError } from '../contracts/errors'
import type { CommentAccessContext } from '../contracts/protocol'
import type { CommentClient } from '../contracts/session'

interface CommentAccessPort extends Pick<
  CommentClient,
  'getAccessContext' | 'setAccessContext'
> {
  hasAuthenticatedSession(): Promise<boolean>
}

interface GuestIdentityPort {
  restore(versionId: number): void
  ensure(versionId: number): Promise<unknown>
}

export function bindCommentAccess(
  client: CommentAccessPort,
  guest: GuestIdentityPort,
) {
  function restoreIdentity(access: CommentAccessContext) {
    if (access.kind === 'share') guest.restore(access.versionId)
  }

  restoreIdentity(client.getAccessContext())

  return {
    updateAccess(access: CommentAccessContext) {
      client.setAccessContext(access)
      restoreIdentity(access)
    },
    async prepareActor() {
      const access = client.getAccessContext()

      if (access.kind !== 'share') return
      if (!access.commentsEnabled)
        throw new CommentError('comments_disabled', '当前分享已关闭评论')

      if (!(await client.hasAuthenticatedSession()))
        await guest.ensure(access.versionId)
    },
  }
}
