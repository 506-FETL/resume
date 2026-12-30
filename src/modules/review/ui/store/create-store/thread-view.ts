import type { ResumeCommentThread } from '../../../contracts/threads'
import type { ResumeCommentStoreState } from '../types'
import { orderThreads } from './order-threads'

type ThreadMap = Record<string, ResumeCommentThread>

export function threadView(
  threadsById: ThreadMap,
  scope: ResumeCommentStoreState['scope'],
) {
  const threads = Object.values(threadsById)
  const counts = { unresolved: 0, resolved: 0, detached: 0 }

  for (const thread of threads) {
    if (thread.deletedAt) continue
    if (thread.anchorStatus === 'detached') counts.detached++
    else if (thread.resolvedAt) counts.resolved++
    else counts.unresolved++
  }

  return {
    threadsById,
    orderedThreadIds: orderThreads(threads, scope),
    counts,
  }
}
