import type {
  ResumeCommentEvent,
  ResumeCommentThread,
} from '../../../contracts/threads'
import {
  appendPendingReply,
  removePendingCreationFromThreads,
} from '../pending-creations'
import { applyCommentEventsToThreadReadStates } from '../read-state'
import type { ResumeCommentStoreState } from '../types'
import { threadView } from './thread-view'

interface ThreadUpdates {
  threads: ResumeCommentThread[]
  events: ResumeCommentEvent[]
  eventSeq: number
  removedThreadId?: string | null
  source: 'events' | 'receipt'
}

export function mergeThreadUpdates(
  state: ResumeCommentStoreState,
  input: ThreadUpdates,
) {
  let threads = { ...state.baseThreadsById }
  let activeThreadId = state.activeThreadId
  let commentRenderKeys = state.commentRenderKeys
  const pendingCreationsByRequestId = { ...state.pendingCreationsByRequestId }
  const events = new Map(state.events.map((event) => [event.eventSeq, event]))

  const newer = new Set(
    state.events
      .filter((event) => event.eventSeq > input.eventSeq)
      .map((event) => event.threadId),
  )

  const removed = new Set<string>()
  const incoming = [...input.events].sort((a, b) => a.eventSeq - b.eventSeq)

  for (const event of incoming) {
    events.set(event.eventSeq, event)

    if (
      event.type === 'thread_deleted' &&
      event.threadId &&
      !newer.has(event.threadId) &&
      event.eventSeq > state.lastEventSeq
    )
      removed.add(event.threadId)

    if (!event.clientRequestId) continue

    const pending = pendingCreationsByRequestId[event.clientRequestId]

    if (!pending) continue

    if (event.commentId)
      commentRenderKeys = {
        ...commentRenderKeys,
        [event.commentId]: pending.commentId,
      }

    threads = removePendingCreationFromThreads(threads, pending)

    if (pending.kind === 'thread' && activeThreadId === pending.threadId)
      activeThreadId = event.threadId

    delete pendingCreationsByRequestId[event.clientRequestId]
  }

  if (input.removedThreadId && !newer.has(input.removedThreadId))
    removed.add(input.removedThreadId)

  for (const thread of input.threads) {
    const current = threads[thread.id]

    // 旧回执不能复活已删除的讨论，也不能以旧修订覆盖实时更新。
    if (thread.scopeId !== state.scope?.id || newer.has(thread.id)) continue
    if (!current && input.eventSeq <= state.lastEventSeq) continue
    if (current && current.revision > thread.revision) continue
    if (
      current &&
      current.revision === thread.revision &&
      input.eventSeq < state.lastEventSeq
    )
      continue

    threads[thread.id] = thread
  }

  for (const pending of Object.values(pendingCreationsByRequestId)) {
    if (pending.kind !== 'reply') continue

    const thread = threads[pending.threadId]

    if (thread)
      threads[pending.threadId] = appendPendingReply(
        thread,
        pending,
        state.baseThreadsById[thread.id],
      )
  }

  const threadReadStateById = applyCommentEventsToThreadReadStates(
    state.threadReadStateById,
    incoming.filter(
      (event) =>
        event.type !== 'thread_deleted' &&
        event.threadId &&
        threads[event.threadId],
    ),
  )

  for (const id of removed) {
    delete threads[id]
    delete threadReadStateById[id]
  }

  // 单笔写入只确认自己。其间未收到的其他线程事件仍要从上次游标补读。
  let lastEventSeq = state.lastEventSeq

  if (input.source === 'events')
    lastEventSeq = Math.max(lastEventSeq, input.eventSeq)

  while (events.has(lastEventSeq + 1)) lastEventSeq++

  return {
    ...threadView(threads, state),
    events: [...events.values()]
      .sort((left, right) => left.eventSeq - right.eventSeq)
      .slice(-500),
    lastEventSeq,
    threadReadStateById,
    activeThreadId:
      activeThreadId && removed.has(activeThreadId) ? null : activeThreadId,
    hoveredThreadId:
      state.hoveredThreadId && removed.has(state.hoveredThreadId)
        ? null
        : state.hoveredThreadId,
    pendingCreationsByRequestId,
    commentRenderKeys,
  }
}
