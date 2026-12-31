import type { CommentThreadReadState } from '@/modules/review/contracts/threads.ts'

export function mergeThreadReads(
  live: Set<string>,
  incoming: CommentThreadReadState[] = [],
  previous: Record<string, CommentThreadReadState> = {},
) {
  const next: Record<string, CommentThreadReadState> = {}

  for (const id of live) if (previous[id]) next[id] = previous[id]

  for (const item of incoming) {
    if (!live.has(item.threadId)) continue

    const before = next[item.threadId]

    next[item.threadId] = {
      threadId: item.threadId,
      latestCommentEventSeq: Math.max(
        before?.latestCommentEventSeq ?? 0,
        item.latestCommentEventSeq,
      ),
      lastReadEventSeq: Math.max(
        before?.lastReadEventSeq ?? 0,
        item.lastReadEventSeq,
      ),
    }
  }

  return next
}

export function isCommentThreadUnread(
  state: CommentThreadReadState,
  scopeLastReadEventSeq: number,
) {
  return (
    state.latestCommentEventSeq >
    Math.max(state.lastReadEventSeq, scopeLastReadEventSeq)
  )
}

export function getUnreadCommentThreadIds(
  states: Record<string, CommentThreadReadState>,
  scopeLastReadEventSeq: number,
) {
  return Object.values(states)
    .filter((state) => isCommentThreadUnread(state, scopeLastReadEventSeq))
    .map((state) => state.threadId)
}
