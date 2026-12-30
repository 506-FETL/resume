// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import type { CommentAccessContext } from '@/modules/review/contracts/protocol'
import { ResumeCommentContext } from '../comment-context'
import { useCommentActions } from '../hooks/use-comment-actions'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store'
import { getUnreadCommentThreadIds } from '@/modules/review/ui/store/read-state'
import {
  bootstrap,
  threadCreatedEvent as event,
  createdThread as created,
  owner,
  share,
  thread,
  comment,
  counts,
  id,
  date,
  selection,
  network,
  response,
  failure,
} from './fixtures'

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    auth: {
      onAuthStateChange: vi.fn(),
      getSession: async () => ({ data: { session: null } }),
    },
  },
}))

vi.mock('@/modules/identity/store', () => ({
  default: {
    getState: () => ({
      currentUser: {
        id: 'me',
        user_metadata: { full_name: '小林', avatar_url: 'data:,' },
      },
    }),
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

function setup(access: CommentAccessContext = owner) {
  const store = createResumeCommentStore()
  const state = store.getState

  state().replaceScope(bootstrap())

  const { client, prepareActor } = createCommentSession(access)
  const invalidateAccess = vi.fn()
  const beforeWrite = vi.fn(async () => {})
  const context = { store, client, prepareActor, invalidateAccess, beforeWrite }

  const { result } = renderHook(useCommentActions, {
    wrapper: ({ children }) => (
      <ResumeCommentContext value={context}>{children}</ResumeCommentContext>
    ),
  })

  return {
    ...network(),
    ...context,
    state,
    actions: () => result.current,
    target: state().threadsById.thread,
  }
}

test.each(['http', 'realtime'])(
  '%s 先确认新线程时，刷新、回声、迟到回执保留唯一正文、头像和渲染标识',
  async (first) => {
    const { state, actions, body, fetch, beforeWrite } = setup()

    const receipt = {
      thread: created,
      event,
      counts: { ...counts, unresolved: 2 },
    }

    let settle!: (r: Response) => void

    fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        settle = resolve
      }),
    )

    state().setSelection(selection)
    state().setDraft('new-thread', comment.body)

    const pending = (await act(() => actions().createThread(comment.body)))!
    const { threadId, commentId, requestId } = pending

    expect(state().selection).toBeNull()
    expect(state().draftsByThreadKey).toEqual({})

    expect(state().threadsById[threadId].comments[0]).toMatchObject({
      author: { displayName: '小林', avatarUrl: 'data:,' },
      delivery: { state: 'sending' },
    })

    expect(state().orderedThreadIds[0]).toBe(threadId)
    expect(beforeWrite).toHaveBeenCalledOnce()

    expect(body()).toMatchObject({
      op: 'create_thread',
      requestId,
      documentHash: 'doc',
      anchor: { createdAtContentHash: 'doc' },
    })

    state().replaceScope(bootstrap())
    expect(state().threadsById[threadId]).toBeDefined()

    const echo = async () => {
      fetch.mockResolvedValueOnce(
        response({
          hasMore: false,
          throughEventSeq: 9,
          threads: [created],
          events: [{ ...event, client_request_id: requestId }],
        }),
      )

      await act(() => actions().refreshThreads())
    }

    if (first === 'realtime') await echo()

    settle(response(receipt))
    await waitFor(() => expect(state().counts.unresolved).toBe(2))

    if (first === 'http') await echo()

    expect(state().pendingCreationsByRequestId).toEqual({})
    expect(state().events).toHaveLength(1)
    expect([...state().orderedThreadIds].sort()).toEqual(['new', 'thread'])
    expect(state().activeThreadId).toBe('new')
    expect(state().commentRenderKeys[id]).toBe(commentId)
    expect(state().threadReadStateById.new.lastReadEventSeq).toBe(9)

    expect(
      getUnreadCommentThreadIds(
        state().threadReadStateById,
        state().lastReadEventSeq,
      ),
    ).toEqual(['thread'])
  },
)

test('回复失败只保留一份可重试正文，重试沿用请求号和原父评论，换版本时清除渲染标识', async () => {
  const { actions, state, fetch, target, body } = setup()

  fetch.mockResolvedValueOnce(failure('unexpected', '稍后重试'))

  const pending = (await act(() => actions().createReply(target, '补充一条')))!
  const comments = () => state().threadsById.thread.comments

  await waitFor(() => expect(comments()[1].delivery?.state).toBe('failed'))
  expect(await actions().createReply(target, '重复')).toBeNull()
  expect(comments()[1].delivery?.errorMessage).toBe('稍后重试')

  const failed = comments()[1]

  state().replaceThreads({ ...bootstrap(), events: [] })
  expect(comments()[1]).toEqual(failed)
  state().replaceScope(bootstrap())
  expect(comments()[1]).toEqual(failed)
  expect(fetch).toHaveBeenCalledOnce()
  expect(comments()).toHaveLength(2)
  expect(comments()[1].body).toBe('补充一条')

  const reply = { ...comment, id: 'reply', parent_id: id, body: '补充一条' }

  fetch.mockResolvedValueOnce(
    response({
      thread: { ...thread, comments: [comment, reply] },
      event: {
        ...event,
        type: 'comment_replied',
        thread_id: 'thread',
        commentId: null,
      },
      commentId: 'reply',
      counts,
    }),
  )

  await act(() => actions().retryPendingCreation(pending.requestId))
  expect(body(1)).toEqual(body())

  expect(body()).toMatchObject({
    op: 'create_reply',
    parentCommentId: id,
    expectedRevision: 2,
  })

  expect(comments().map((c) => c.id)).toEqual([id, 'reply'])
  expect(state().commentRenderKeys.reply).toBe(pending.commentId)
  state().beginScopeSwitch()
  expect(state().commentRenderKeys).toEqual({})
})

test('换版后拒绝旧选区，已关闭评论的分享不能发起写请求，失败草稿可放弃', async () => {
  const { state, actions, fetch } = setup({ ...share, commentsEnabled: false })

  await act(() =>
    actions().createThread('过期', {
      scopeId: 'scope',
      scopeEpoch: 0,
      selection,
    }),
  )

  expect(actions().errorMessage).toContain('切换')
  state().setSelection(selection)

  const pending = (await act(() => actions().createThread('不可发送')))!

  expect(
    state().threadsById[pending.threadId].comments[0].delivery,
  ).toMatchObject({ state: 'failed', errorMessage: '当前分享已关闭评论' })

  actions().discardPendingCreation(pending.requestId)
  expect(state().activeThreadId).toBeNull()
  expect(state().orderedThreadIds).toEqual(['thread'])
  expect(fetch).not.toHaveBeenCalled()
})

test('匿名首次发送创建身份并携带到后续请求，分享过期通知外层', async () => {
  const { state, actions, fetch, body, invalidateAccess } = setup(share)

  fetch
    .mockResolvedValueOnce(response({ anonymousId: id }))
    .mockResolvedValueOnce(failure('stale_release'))

  state().setSelection(selection)
  await act(() => actions().createThread('建议'))

  await waitFor(() =>
    expect(invalidateAccess).toHaveBeenCalledWith('stale_release'),
  )

  expect(body().op).toBe('create_anonymous_identity')
  expect(body(1).anonymous).toEqual({ id, secret: body().anonymousSecret })
})

test('编辑先显示新正文，失败回滚保留草稿，再次提交用回执正文替换并清草稿', async () => {
  const { state, actions, fetch, target } = setup()
  const key = 'edit:' + id

  state().setDraft(key, '本地文字')

  const current = () => state().threadsById.thread.comments[0].body

  fetch.mockResolvedValueOnce(failure('stale_revision', '内容已变化'))

  await act(async () => {
    const edit = actions().editComment(target, id, '本地文字')

    expect(current()).toBe('本地文字')
    await edit
  })

  expect(current()).toBe(comment.body)
  expect(state().draftsByThreadKey[key]).toBe('本地文字')
  expect(actions().errorMessage).toBe('内容已变化')
  act(() => actions().clearError())

  fetch.mockResolvedValueOnce(
    response({
      thread: { ...thread, comments: [{ ...comment, body: '保存结果' }] },
      counts,
      commentId: id,
    }),
  )

  await act(() => actions().editComment(target, id, '本地文字'))
  expect(current()).toBe('保存结果')
  expect(state().draftsByThreadKey).toEqual({})
  expect(state().mutationErrors).toEqual({})
})

test('删除已被另一端移除的评论和讨论按成功处理，未解决计数只减一次', async () => {
  const { actions, fetch, state, target } = setup()

  fetch
    .mockResolvedValueOnce(failure('not_found'))
    .mockResolvedValueOnce(failure('not_found'))

  expect(await act(() => actions().deleteComment(target, id))).toBe(true)
  expect(state().threadsById.thread.comments[0].body).toBe('')
  expect(await act(() => actions().deleteThread(target))).toBe(true)
  expect(state().orderedThreadIds).toEqual([])
  expect(state().counts.unresolved).toBe(0)
  expect(state().pendingEntities).toEqual({})
})

test('解决和重开只在回执后生效，重新关联先同步当前文档再提交并清选区', async () => {
  const { state, actions, fetch, target, beforeWrite, body } = setup()
  const current = () => state().threadsById.thread

  fetch
    .mockResolvedValueOnce(
      response({
        thread: { ...thread, resolved_at: date },
        counts: { ...counts, resolved: 1, unresolved: 0 },
      }),
    )
    .mockResolvedValueOnce(response({ thread, counts }))
    .mockResolvedValueOnce(response({ thread, counts }))

  await act(async () => {
    const resolving = actions().resolveThread(target)

    expect(current().resolvedAt).toBeNull()
    await resolving
  })

  expect(current().resolvedAt).toBe(date)
  await act(() => actions().reopenThread(current()))
  expect(current().resolvedAt).toBeNull()
  expect(await actions().relinkThread(target)).toBeNull()
  state().beginRelink('thread')
  state().setSelection(selection)
  await act(() => actions().relinkThread(target))
  expect(beforeWrite).toHaveBeenCalledOnce()

  expect(body(2)).toMatchObject({
    op: 'relink_anchor',
    expectedRevision: 2,
    anchor: selection.anchor,
  })

  expect(state().selection).toBeNull()
})

test('已读回执推进当前范围，旧快照不能倒退，全部已读仅提交最新事件号', async () => {
  const { state, actions, fetch, body } = setup()

  const unread = () =>
    getUnreadCommentThreadIds(
      state().threadReadStateById,
      state().lastReadEventSeq,
    )

  expect(unread()).toEqual(['thread'])

  fetch
    .mockResolvedValueOnce(response({ scopeLastReadEventSeq: 5 }))
    .mockResolvedValueOnce(response({}))

  await act(() => actions().markThreadRead('thread'))
  await act(() => actions().markThreadRead('thread'))

  expect(body()).toMatchObject({
    op: 'mark_thread_read',
    threadId: 'thread',
    eventSeq: 6,
  })

  state().replaceScope(bootstrap())
  expect(unread()).toEqual([])
  expect(state().lastReadEventSeq).toBe(5)
  await act(() => actions().markAllRead())
  expect(body(1)).toMatchObject({ op: 'mark_read', eventSeq: 8 })

  expect(state().accessibleScopes.map((s) => s.lastReadEventSeq)).toEqual([
    8, 0,
  ])
})

test('同版本切走再返回时，旧编辑和已读请求不能更新新会话', async () => {
  const { state, actions, fetch, target } = setup()

  await act(async () => {
    const operations = [
      actions().editComment(target, id, '不应写入'),
      actions().markThreadRead('thread'),
      actions().markAllRead(),
    ]

    state().beginScopeSwitch()
    state().replaceScope(bootstrap())
    await Promise.all(operations)
  })

  expect(fetch).not.toHaveBeenCalled()
  expect(actions().errorMessage).toContain('评论来源已切换')
  expect(state().lastReadEventSeq).toBe(1)
  expect(state().threadsById.thread).toEqual(target)
})
