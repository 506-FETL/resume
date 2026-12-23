import type { ResumeCommentThread } from '../../../contracts/threads'
import type { CommentMutationSnapshot, ResumeCommentStoreState } from '../types'
import { orderThreads } from './order-threads'

type ThreadMap = Record<string, ResumeCommentThread>

export function applyThreadChange(
  threads: ThreadMap,
  change: CommentMutationSnapshot,
): ThreadMap {
  if (change.kind === 'pending') return threads

  const id = change.threadId
  const thread = threads[id]

  if (!thread || thread.revision !== change.revision) return threads

  const next = { ...threads }

  if (change.kind === 'remove') {
    delete next[id]
  } else {
    next[id] = {
      ...thread,
      comments: thread.comments.map((comment) =>
        comment.id === change.commentId && !comment.deletedAt
          ? { ...comment, ...change.update }
          : comment,
      ),
    }
  }

  return next
}

// 发送中和失败的回复随基础列表更新。编辑和删除只覆盖其原修订，
// 撤回时从当前列表重新计算，避免恢复旧线程、旧计数或已被删除的内容。
export function threadView(
  baseThreadsById: ThreadMap,
  {
    scope,
    optimisticMutations,
  }: Pick<ResumeCommentStoreState, 'scope' | 'optimisticMutations'>,
) {
  const threadsById = Object.values(optimisticMutations).reduce(
    applyThreadChange,
    baseThreadsById,
  )

  const threads = Object.values(threadsById)
  const counts = { unresolved: 0, resolved: 0, detached: 0 }

  for (const thread of threads) {
    if (thread.localOnly || thread.deletedAt) continue
    if (thread.anchorStatus === 'detached') counts.detached++
    else if (thread.resolvedAt) counts.resolved++
    else counts.unresolved++
  }

  return {
    baseThreadsById,
    optimisticMutations,
    threadsById,
    orderedThreadIds: orderThreads(threads, scope),
    counts,
  }
}
