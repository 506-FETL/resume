import { backgroundFailure } from '@/lib/diagnostics'
import type {
  CommentAccessContext,
  CommentBootstrapResult,
} from '../../contracts/protocol'
import type { CommentClient } from '../../contracts/session'
import type { CommentThreadReadState } from '../../contracts/threads'
import { hasServerReadPrincipal } from '../../domain/access'
import type { createCommentCache } from './index'
import type { CommentCacheWriteFence } from './types'

type ReadReceipts = Pick<CommentClient, 'markRead' | 'markThreadRead'>

function reconcileReadStates(
  server: CommentThreadReadState[],
  local: CommentThreadReadState[],
) {
  const localById = new Map(local.map((state) => [state.threadId, state]))
  const pending: CommentThreadReadState[] = []

  // 服务端决定可见的讨论集合。本机只推进这些讨论的已读游标。
  const threadReadStates = server.map((state) => {
    const cached = localById.get(state.threadId)

    if (!cached || cached.lastReadEventSeq <= state.lastReadEventSeq)
      return state

    pending.push(cached)

    return {
      ...state,
      latestCommentEventSeq: Math.max(
        state.latestCommentEventSeq,
        cached.lastReadEventSeq,
      ),
      lastReadEventSeq: cached.lastReadEventSeq,
    }
  })

  return { threadReadStates, pending }
}

export function bindCommentRefresh(
  cache: ReturnType<typeof createCommentCache>,
) {
  return (
    access: CommentAccessContext,
    authenticatedUserId: string | null,
    data: CommentBootstrapResult,
  ) => {
    const { versionId } = data.version

    cache.rememberCommentVersionHint(access, versionId)

    const key = cache.deriveCommentCacheKey(
      access,
      versionId,
      authenticatedUserId,
    )

    const localCursor = key ? cache.readCommentReadCursor(key) : 0

    // 同版本分享的可见范围可能不同，只复用已读位置，不读取或写入分享正文。
    const documentKey = access.kind === 'share' ? null : key
    const local = key ? cache.readCommentThreadReadCursors(key) : []

    const { threadReadStates, pending } = reconcileReadStates(
      data.threadReadStates,
      local,
    )

    if (documentKey && local.length) {
      const liveIds = new Set(data.threads.map((thread) => thread.id))

      if (local.some((state) => !liveIds.has(state.threadId)))
        cache.pruneCommentThreadReadCursors(documentKey, liveIds)
    }

    function persist(client: ReadReceipts, fence: CommentCacheWriteFence) {
      if (documentKey)
        cache
          .writeCommentCache(documentKey, { ...data, threadReadStates }, fence)
          .catch(backgroundFailure.projection)

      if (!hasServerReadPrincipal(access, authenticatedUserId)) return

      // 本机已读游标领先时补报上一次网络中断的回执。
      if (localCursor > data.lastReadEventSeq)
        client.markRead(localCursor).catch(backgroundFailure.save)

      for (const state of pending)
        client
          .markThreadRead(state.threadId, state.lastReadEventSeq)
          .catch(backgroundFailure.save)
    }

    return {
      lastReadEventSeq: Math.max(data.lastReadEventSeq, localCursor),
      threadReadStates,
      persist,
    }
  }
}
