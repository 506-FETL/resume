// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import type { CommentAccessContext } from '@/modules/review/contracts/protocol'
import { ResumeCommentContext } from '../comment-actions-provider'
import { useCommentActions } from '../hooks/use-comment-actions'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store'
import { getUnreadCommentThreadIds } from '@/modules/review/ui/store/read-state'
import {
  bootstrap,
  createdThread as created,
  owner,
  share,
  thread,
  comment,
  id,
  date,
  selection,
  network,
  response,
  failure,
} from './fixtures'

vi.mock('@/lib/transport/supabase/client', async () => ({
  default: await import('@/modules/review/flows/threads/__SPEC__/client'),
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

  const context = {
    store,
    client,
    prepareActor,
    refreshThreads: async () => {},
    invalidateAccess,
    beforeWrite,
  }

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
    target: state()
      .threads()
      .find((t) => t.id === 'thread')!,
  }
}

test('服务端确认前保留选区和草稿，确认后展示一次，旧快照不回退', async () => {
  const { state, actions, body, fetch, beforeWrite } = setup()
  let finish!: (r: Response) => void

  fetch.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    }),
  )

  state().setSelection(selection)
  state().setDraft('new-thread', comment.body)

  let task!: ReturnType<ReturnType<typeof actions>['createThread']>

  act(() => {
    task = actions().createThread(comment.body)
  })

  await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
  expect(beforeWrite).toHaveBeenCalledOnce()
  expect(state().selection).toBe(selection)
  expect(state().draftsByThreadKey['new-thread']).toBe(comment.body)

  expect(
    state()
      .threads()
      .map((item) => item.id),
  ).toEqual(['thread'])

  expect(state().pendingEntities['new-thread']).toBe(true)

  expect(body()).toMatchObject({
    op: 'create_thread',
    requestId: expect.any(String),
    documentHash: 'doc',
    anchor: { createdAtContentHash: 'doc' },
  })

  await act(async () => {
    finish(
      response({
        thread: created,
      }),
    )

    await task
  })

  state().replaceScope(bootstrap())
  expect(state().selection).toBeNull()
  expect(state().draftsByThreadKey).toEqual({})
  expect(state().pendingEntities).toEqual({})

  expect(
    [
      ...state()
        .threads()
        .map((item) => item.id),
    ].sort(),
  ).toEqual(['new', 'thread'])

  expect(state().activeThreadId).toBe('new')
  expect(state().threadReadStateById.new.lastReadEventSeq).toBe(9)

  expect(
    getUnreadCommentThreadIds(
      state().threadReadStateById,
      state().lastReadEventSeq,
    ),
  ).toEqual(['thread'])
})

test('回复失败只保留一份可重试正文，重试沿用请求号和原父评论', async () => {
  const { actions, state, fetch, target, body } = setup()

  fetch.mockResolvedValueOnce(failure('unexpected', '稍后重试'))

  const key = 'reply:thread:root'

  state().setDraft(key, '补充一条')

  const comments = () =>
    state()
      .threads()
      .find((t) => t.id === 'thread')!.comments

  await act(() => actions().createReply(target, '补充一条'))
  expect(actions().errorMessage).toBe('稍后重试')
  state().replaceScope(bootstrap())
  expect(state().draftsByThreadKey[key]).toBe('补充一条')
  expect(comments()).toHaveLength(1)

  const reply = { ...comment, id: 'reply', parent_id: id, body: '补充一条' }

  fetch.mockResolvedValueOnce(
    response({
      thread: { ...thread, comments: [comment, reply] },
    }),
  )

  await act(() => actions().createReply(target, '补充一条'))
  expect(body(1)).toEqual(body())

  expect(body()).toMatchObject({
    op: 'create_reply',
    parentCommentId: id,
  })

  expect(body()).not.toHaveProperty('expectedRevision')

  expect(comments().map((c) => c.id)).toEqual([id, 'reply'])
  expect(state().draftsByThreadKey[key]).toBeUndefined()
})

test('换版后拒绝旧选区，已关闭评论的分享不能发起写请求，失败保留原选区', async () => {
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

  expect(await act(() => actions().createThread('不可发送'))).toBeNull()
  expect(actions().errorMessage).toBe('当前分享已关闭评论')
  expect(state().selection).toBe(selection)
  expect(state().activeThreadId).toBeNull()

  expect(
    state()
      .threads()
      .map((item) => item.id),
  ).toEqual(['thread'])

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

test('编辑确认前显示原文，失败保留草稿，再次提交用回执正文替换并清草稿', async () => {
  const { state, actions, fetch, target, body } = setup()
  const key = 'edit:' + id

  state().setDraft(key, '本地文字')

  const current = () =>
    state()
      .threads()
      .find((t) => t.id === 'thread')!.comments[0].body

  fetch.mockResolvedValueOnce(failure('stale_revision', '内容已变化'))

  await act(async () => {
    const edit = actions().editComment(target, id, '本地文字')

    expect(current()).toBe(comment.body)
    await edit
  })

  expect(current()).toBe(comment.body)
  expect(state().draftsByThreadKey[key]).toBe('本地文字')
  expect(actions().errorMessage).toBe('内容已变化')
  act(() => actions().clearError())

  fetch.mockResolvedValueOnce(
    response({
      thread: { ...thread, comments: [{ ...comment, body: '保存结果' }] },
      commentId: id,
    }),
  )

  state().replaceScope({
    ...bootstrap(),
    threads: [{ ...target, revision: 3 }],
  })

  await act(() => actions().editComment(target, id, '本地文字'))
  expect(body(1)).toMatchObject({ expectedUpdatedAt: comment.updated_at })
  expect(body(1)).not.toHaveProperty('expectedRevision')
  expect(body(1)).not.toHaveProperty('requestId')
  expect(current()).toBe('保存结果')
  expect(state().draftsByThreadKey).toEqual({})
  expect(state().mutationErrors).toEqual({})
})

test('缺失讨论的成功响应不当作已删除，也不清空编辑草稿', async () => {
  const { actions, fetch, state, target } = setup()
  const key = 'edit:' + id

  state().setDraft(key, '草稿')
  fetch.mockResolvedValueOnce(response({}))
  await act(() => actions().editComment(target, id, '草稿'))

  expect(state().threads()[0]?.comments[0].body).toEqual(comment.body)
  expect(state().draftsByThreadKey[key]).toEqual('草稿')
})

test('删除已被另一端移除的评论和讨论按成功处理', async () => {
  const { actions, fetch, state, target } = setup()

  fetch
    .mockResolvedValueOnce(failure('not_found'))
    .mockResolvedValueOnce(failure('not_found'))

  expect(await act(() => actions().deleteComment(target, id))).toBe(true)

  expect(
    state()
      .threads()
      .find((t) => t.id === 'thread')!.comments[0].body,
  ).toBe('')

  expect(await act(() => actions().deleteThread(target))).toBe(true)

  expect(state().threads()).toEqual([])
  expect(state().pendingEntities).toEqual({})
})

test('解决和重开只在回执后生效，重新关联先同步当前文档再提交并清选区', async () => {
  const { state, actions, fetch, target, beforeWrite, body } = setup()

  const current = () =>
    state()
      .threads()
      .find((t) => t.id === 'thread')!

  fetch
    .mockResolvedValueOnce(
      response({
        thread: { ...thread, resolved_at: date },
      }),
    )
    .mockResolvedValueOnce(response({ thread }))
    .mockResolvedValueOnce(response({ thread }))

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
    .mockResolvedValueOnce(response({ scopeLastReadEventSeq: 5 }, 6))
    .mockResolvedValueOnce(response({ scopeLastReadEventSeq: 8 }, 8))

  await act(() => actions().selectThread('thread'))
  await act(() => actions().selectThread('thread'))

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

  expect(state().lastReadEventSeq).toBe(8)
})

test.each(['单条', '全部'])(
  '%s已读提交失败保留未读状态，再点成功才确认',
  async (kind) => {
    const { state, actions, fetch } = setup()
    const single = kind === '单条'

    const read = () =>
      single ? actions().selectThread('thread') : actions().markAllRead()

    const unread = () =>
      getUnreadCommentThreadIds(
        state().threadReadStateById,
        state().lastReadEventSeq,
      )

    fetch
      .mockRejectedValueOnce(new Error('断网'))
      .mockResolvedValueOnce(
        response({ scopeLastReadEventSeq: single ? 5 : 8 }, single ? 6 : 8),
      )

    await act(read)
    expect(actions().errorMessage).toBe('无法连接评论服务')
    expect(unread()).toEqual(['thread'])

    await act(read)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(actions().errorMessage).toBeNull()
    expect(unread()).toEqual([])
  },
)

test('同版本切走再返回时，旧编辑和已读请求不能更新新会话', async () => {
  const { state, actions, fetch, target } = setup()

  let finish!: (res: Response) => void

  fetch.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    }),
  )

  await act(async () => {
    const operations = [
      actions().editComment(target, id, '不应写入'),
      actions().selectThread('thread'),
    ]

    expect(fetch).toHaveBeenCalledOnce()
    state().beginScopeSwitch()
    state().replaceScope(bootstrap())
    finish(response({ scopeLastReadEventSeq: 8 }))
    await Promise.all(operations)
  })

  expect(fetch).toHaveBeenCalledOnce()
  expect(actions().errorMessage).toBeNull()
  expect(state().lastReadEventSeq).toBe(1)

  expect(
    state()
      .threads()
      .find((t) => t.id === 'thread')!,
  ).toEqual(target)
})
