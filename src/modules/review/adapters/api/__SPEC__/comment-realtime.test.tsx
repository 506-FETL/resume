// @vitest-environment jsdom
import { onlineManager } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import type { ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import user, { type SupabaseUser } from '@/modules/identity/store'
import type { CommentAccessContext } from '../../../contracts/protocol'
import { ResumeCommentProvider } from '@/modules/review/flows/threads/comment-provider'
import { useResumeCommentContext } from '@/modules/review/flows/threads/comment-context'
import { useCommentActions } from '@/modules/review/flows/threads/hooks/use-comment-actions'
import {
  comment,
  selection,
  id,
  owner,
  share,
  raw,
  network,
  response,
  failure,
  thread,
} from '@/modules/review/flows/threads/__SPEC__/fixtures'

const sdk = vi.hoisted(() => ({
  channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn() })),
  removeChannel: vi.fn(async () => {}),
  auth: {
    onAuthStateChange: vi
      .fn()
      .mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
  },
}))

vi.mock('@/lib/transport/supabase/client', async () => ({
  default: {
    ...sdk,
    ...(await import('@/modules/review/flows/threads/__SPEC__/client')),
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  workspaceQueryClient.mount()
  user.getState().setCurrentUser({ id: 'me' } as SupabaseUser)
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  workspaceQueryClient.unmount()
  workspaceQueryClient.clear()
  onlineManager.setOnline(true)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

function channel(index = 0) {
  const { subscribe, on } = sdk.channel.mock.results[index].value

  return {
    status: (value: string) => subscribe.mock.calls[0][0](value),
    broadcast: (eventSeq: number, type = 'create_reply') =>
      on.mock.calls[0][2]({ payload: { type, eventSeq } }),
  }
}

async function flush(ms = 3) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function start(
  access: CommentAccessContext = share,
  refreshAccess?: () => Promise<CommentAccessContext>,
  initial = response(raw, 8),
) {
  const { fetch, body } = network()

  fetch.mockResolvedValueOnce(initial)

  const invalid = vi.fn()

  const wrapper = ({ children }: { children: ReactNode }) => (
    <ResumeCommentProvider
      access={access}
      onAccessInvalidated={invalid}
      refreshAccess={refreshAccess}
    >
      {children}
    </ResumeCommentProvider>
  )

  const { result, unmount } = renderHook(
    () => ({
      ...useResumeCommentContext(),
      actions: useCommentActions(),
    }),
    { wrapper },
  )

  await flush()

  return {
    fetch,
    body,
    invalid,
    unmount,
    state: result.current.store.getState,
    actions: result.current.actions,
  }
}

test.each([
  { loggedIn: true, anonymous: false },
  { loggedIn: true, anonymous: true },
  { loggedIn: false, anonymous: true },
])(
  '分享删除留言使用当前身份，登录 $loggedIn，匿名留言 $anonymous',
  async ({ loggedIn, anonymous }) => {
    if (!loggedIn) user.getState().setCurrentUser(null)
    if (anonymous)
      localStorage.setItem(
        'resume-comment-anonymous-version:3',
        JSON.stringify({
          version: 1,
          anonymousId: id,
          secret: btoa('a'.repeat(32)),
        }),
      )

    const target = anonymous
      ? {
          ...comment,
          author_kind: 'anonymous',
          author_user_id: null,
          author_anonymous_id: id,
        }
      : comment

    const { fetch, state, actions, unmount } = await start(
      share,
      undefined,
      response(
        {
          ...raw,
          scope: { ...raw.scope, owner_user_id: 'other' },
          threads: [{ ...thread, comments: [target] }],
        },
        8,
      ),
    )

    fetch.mockResolvedValueOnce(
      response({
        thread: null,
      }),
    )

    expect(
      await act(() =>
        actions.deleteComment(
          state()
            .threads()
            .find((t) => t.id === 'thread')!,
          id,
        ),
      ),
    ).toBeTruthy()

    await flush()

    unmount()
  },
)

test('版本更新终止旧连接并保留草稿，后续上线事件不会复活旧分享', async () => {
  const { fetch, invalid, state } = await start(share, async () => ({
    ...share,
    versionId: 4,
  }))

  state().setDraft('new-thread', '还没写完')
  channel().broadcast(10, 'settings_changed')
  await flush()
  expect(invalid).toHaveBeenCalledWith('stale_release')
  expect(state().accessState).toBe('unavailable')
  expect(state().preserveDraftsOnNextScope).toBe(true)
  expect(sdk.removeChannel).toHaveBeenCalledOnce()
  window.dispatchEvent(new Event('online'))
  await flush(61000)
  expect(fetch).toHaveBeenCalledOnce()
})

test.each(['comments_disabled', 'share_unavailable'])(
  '服务端返回 %s 后停止自动补发',
  async (code) => {
    const refresh = vi.fn(async () => share)
    const { fetch, invalid, state } = await start(share, refresh)

    fetch.mockResolvedValueOnce(failure(code))
    channel().broadcast(9)
    await flush(5000)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(state().lastError).toBe(code)

    if (code === 'comments_disabled') {
      expect(state().accessState).toBe('read_only')

      fetch.mockResolvedValueOnce(response(raw, 9))

      await flush(55000)
      expect(fetch).toHaveBeenCalledTimes(2)
      channel().broadcast(9, 'settings_changed')
      await flush()
      expect(state().accessState).toBe('active')
      expect(fetch).toHaveBeenCalledTimes(3)
    } else {
      expect(invalid).toHaveBeenCalledWith(code)
      expect(state().accessState).toBe('unavailable')
    }
  },
)

test('未授权后仅在用户令牌刷新时恢复，卸载后释放订阅', async () => {
  const { fetch, state, unmount } = await start(owner)

  fetch
    .mockResolvedValueOnce(failure('unauthorized'))
    .mockResolvedValueOnce(response(raw, 9))

  channel().broadcast(9)
  await flush(3000)
  expect(state().lastError).toBe('unauthorized')

  const onAuth = sdk.auth.onAuthStateChange

  onAuth.mock.calls[0][0]('TOKEN_REFRESHED', { access_token: 'new' })
  await flush()
  expect(state().connection).toBe('connecting')
  expect(state().lastError).toBeNull()
  unmount()

  expect(
    onAuth.mock.results[0].value.data.subscription.unsubscribe,
  ).toHaveBeenCalledOnce()
})

test('快速保存后按简历重读活动版本，草稿留在原讨论，新评论写入新范围', async () => {
  const { fetch, body, state, actions, unmount } = await start(owner)

  state().setDraft('reply:thread:root', '仍在补充')

  const next = {
    ...raw,
    scope: { ...raw.scope, id: 'next', version_id: 4, next_event_seq: 0 },
    scopeRealtime: { ...raw.scopeRealtime, topic: 'next-topic' },
    version: { ...raw.version, id: 4, version_no: 2 },
    threads: [],
    threadReadStates: [],
  }

  fetch.mockResolvedValueOnce(response(next, 0))
  await act(() => actions.refreshThreads())
  await flush()
  expect(body(1)).toMatchObject({ op: 'bootstrap_scope', resumeId: 'resume' })
  expect(body(1)).not.toHaveProperty('scopeId')
  expect(state().threads()).toEqual([])

  expect(
    state().draftsByScopeId.scope.draftsByThreadKey['reply:thread:root'],
  ).toBe('仍在补充')

  expect(sdk.channel).toHaveBeenLastCalledWith('next-topic')

  state().setSelection(selection)

  fetch.mockResolvedValueOnce(
    response({ thread: { ...thread, scope_id: 'next' } }, 1),
  )

  await act(() => actions.createThread('新版本评论'))
  expect(body(2)).toMatchObject({ op: 'create_thread', scopeId: 'next' })
  unmount()
})

test('通知与断线重连重读当前可见范围，不回放旧事件，不覆盖草稿', async () => {
  const { fetch, body, state, unmount } = await start(owner)

  state().setDraft('new-thread', '未发送')
  fetch.mockResolvedValueOnce(response(raw, 9))

  const updates = channel()

  updates.status('SUBSCRIBED')
  await flush()
  expect(fetch).toHaveBeenCalledOnce()
  updates.broadcast(-1)
  await flush()
  expect(fetch).toHaveBeenCalledOnce()
  updates.broadcast(9)
  await flush()
  expect(body(1).op).toBe('bootstrap_scope')
  expect(state().lastEventSeq).toBe(9)
  updates.broadcast(9)
  expect(fetch).toHaveBeenCalledTimes(2)

  fetch.mockResolvedValueOnce(
    response({ ...raw, threads: [], threadReadStates: [] }, 519),
  )

  updates.broadcast(519)
  await flush()
  expect(state().threads()).toEqual([])
  expect(state().draftsByThreadKey['new-thread']).toBe('未发送')
  updates.status('CHANNEL_ERROR')
  expect(state().connection).toBe('offline')
  fetch.mockResolvedValueOnce(response(raw, 520))
  updates.status('SUBSCRIBED')
  await flush()

  expect(
    state()
      .threads()
      .find((t) => t.id === 'thread')!,
  ).toBeTruthy()

  expect(fetch).toHaveBeenCalledTimes(4)
  unmount()
  updates.broadcast(521)
  expect(fetch).toHaveBeenCalledTimes(4)
  expect(sdk.removeChannel).toHaveBeenCalledOnce()
})

test('离线进入不读旧正文，重新联网后加载，长期在线不轮询', async () => {
  onlineManager.setOnline(false)

  const { fetch, state, unmount } = await start()

  expect(fetch).not.toHaveBeenCalled()
  expect(state().scope).toBeNull()
  expect(state().connection).toBe('offline')
  onlineManager.setOnline(true)
  await flush()
  expect(state().scope?.id).toBe('scope')
  await flush(900_000)
  expect(fetch).toHaveBeenCalledOnce()
  unmount()
})

test('网络故障按查询策略重试，收到较新的通知重读完整快照', async () => {
  const { fetch, state, unmount } = await start(
    owner,
    undefined,
    failure('unexpected'),
  )

  fetch.mockResolvedValueOnce(response(raw, 8))
  await flush(1200)
  expect(state().scope?.id).toBe('scope')
  fetch.mockResolvedValueOnce(response(raw, 9))
  channel().broadcast(10, 'create_thread')
  await flush()
  expect(state().lastEventSeq).toBe(9)
  unmount()
})

test('同一版本的不同分享链接不共用评论，两次卸载后不保留正文缓存', async () => {
  const first = await start(share)

  const second = await start(
    { ...share, shareId: 'another' },
    undefined,
    response({ ...raw, threads: [] }, 8),
  )

  expect(
    first
      .state()
      .threads()
      .find((t) => t.id === 'thread')!,
  ).toBeTruthy()

  expect(second.state().threads()).toEqual([])
  first.unmount()
  second.unmount()
  await flush(10)

  expect(
    workspaceQueryClient.getQueriesData({ queryKey: ['comments'] }),
  ).toEqual([])
})
