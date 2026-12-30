// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { ResumeCommentClient } from '../client'
import type { CommentAccessContext } from '../../../contracts/protocol'
import { ResumeCommentRealtimeSubscription } from '../realtime'
import { ResumeCommentProvider } from '@/modules/review/flows/threads/comment-provider'
import { useResumeCommentContext } from '@/modules/review/flows/threads/comment-context'
import { useCommentActions } from '@/modules/review/flows/threads/hooks/use-comment-actions'
import {
  comment,
  id,
  owner,
  share,
  raw,
  realtime,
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

vi.mock('@/lib/transport/supabase/client', () => ({ default: sdk }))

const cache = vi.hoisted(() => ({
  remove: vi.fn(),
  change: vi.fn(),
  read: vi.fn(),
}))

vi.mock('../cache-storage', () => ({
  cacheStorage: {
    open: async () => cache,
    now: Date.now,
    local: () => localStorage,
  },
}))

vi.mock('../client/transport/auth-token', () => ({
  getCommentAuthToken: async () =>
    user.getState().currentUser ? 'session' : null,
  get cachedAuthUserId() {
    return user.getState().currentUser?.id
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  user.getState().setCurrentUser({ id: 'me' } as SupabaseUser)
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

function channel(index = 0) {
  const { subscribe, on } = sdk.channel.mock.results[index].value

  return {
    status: (value: string) => subscribe.mock.calls[0][0](value),
    broadcast: (
      eventSeq: number,
      type = 'comment_replied',
      schemaVersion = 1,
    ) => on.mock.calls[0][2]({ payload: { type, eventSeq, schemaVersion } }),
  }
}

async function flush(ms = 0) {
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

test.each([{ kind: 'owner', versionId: 3 } as const, share])(
  '$kind 首次鉴权失败后凭据恢复会重新加载并订阅',
  async (access) => {
    const { fetch, body, state, unmount } = await start(
      access,
      access.kind === 'share'
        ? async () => ({ ...share, accessToken: 'new' })
        : undefined,
      failure('unauthorized'),
    )

    expect(state().lastError).toBe('unauthorized')
    expect(sdk.channel).not.toHaveBeenCalled()
    expect(cache.read).not.toHaveBeenCalled()
    fetch.mockResolvedValueOnce(response(raw, 8))

    if (access.kind === 'owner')
      sdk.auth.onAuthStateChange.mock.calls[0][0]('TOKEN_REFRESHED', {
        access_token: 'new',
      })

    await flush(60_000)
    expect(sdk.channel).toHaveBeenCalledOnce()
    expect(body(1).op).toBe('bootstrap_scope')

    if (access.kind === 'share') expect(body(1).accessToken).toBe('new')

    expect(state().orderedThreadIds).toEqual(['thread'])
    expect(state().lastError).toBeNull()
    unmount()
  },
)

test('本地缓存删除失败不阻塞在线增量和后续通知', async () => {
  const { fetch, state, unmount } = await start(owner)

  cache.remove.mockRejectedValueOnce(new Error('IndexedDB 不可用'))

  fetch.mockResolvedValueOnce(
    response({
      hasMore: false,
      throughEventSeq: 9,
      events: [{ type: 'thread_deleted', event_seq: 9, thread_id: 'thread' }],
    }),
  )

  channel().status('SUBSCRIBED')
  await flush()
  expect(cache.remove).toHaveBeenCalledWith('version:3:principal:owner:me')
  expect(state().orderedThreadIds).toEqual([])
  expect(state().connection).toBe('live')

  fetch.mockResolvedValueOnce(
    response(
      {
        hasMore: false,
        throughEventSeq: 10,
        events: [{ type: 'document_synced', event_seq: 10 }],
      },
      10,
    ),
  )

  channel().broadcast(10)
  await flush()
  expect(state().lastEventSeq).toBe(10)
  unmount()
})

test('分享增量刷新和讨论不可见都不清理同账号的协作正文缓存', async () => {
  const { fetch, state, actions, unmount } = await start()

  fetch
    .mockResolvedValueOnce(
      response({
        hasMore: false,
        throughEventSeq: 9,
        events: [{ type: 'document_synced', event_seq: 9 }],
      }),
    )
    .mockResolvedValueOnce(failure('not_found'))

  await act(() => actions.refreshThreads())
  expect(state().lastEventSeq).toBe(9)

  expect(
    await act(() => actions.deleteComment(state().threadsById.thread, id)),
  ).toBe(true)

  expect(cache.remove).not.toHaveBeenCalled()
  unmount()
})

test.each([
  { loggedIn: true, anonymous: false },
  { loggedIn: true, anonymous: true },
  { loggedIn: false, anonymous: true },
])(
  '分享确认删除只清理已登录者同版本的协作缓存，登录 $loggedIn，匿名留言 $anonymous',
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
        removedCommentId: id,
        event: { type: 'comment_deleted', event_seq: 9, thread_id: 'thread' },
        counts: raw.counts,
      }),
    )

    expect(
      await act(() => actions.deleteComment(state().threadsById.thread, id)),
    ).toBeTruthy()

    await flush()

    if (loggedIn)
      expect(cache.remove).toHaveBeenCalledExactlyOnceWith(
        'version:3:principal:user:me',
      )
    else expect(cache.remove).not.toHaveBeenCalled()

    unmount()
  },
)

test('删除讨论的回执不等待本地缓存清理', async () => {
  const { fetch, state, actions, unmount } = await start(owner)
  const pending = deferred<void>()

  cache.remove.mockReturnValueOnce(pending.promise)
  fetch.mockResolvedValueOnce(failure('not_found'))

  const confirmed = vi.fn()

  await act(async () => {
    actions.deleteThread(state().threadsById.thread).then(confirmed)
    await vi.advanceTimersByTimeAsync(0)
  })

  pending.resolve()
  expect(cache.remove).toHaveBeenCalledWith('version:3:principal:owner:me')
  expect(confirmed).toHaveBeenCalledWith(true)
  unmount()
})

test('首次订阅补齐缺口、忽略重复通知，协议变化重新初始化，断线重订阅且旧通知失效', async () => {
  const { fetch, body, state, unmount } = await start()
  const live = channel()

  fetch.mockResolvedValueOnce(
    response({
      hasMore: false,
      throughEventSeq: 9,
      events: [{ type: 'thread_deleted', event_seq: 9, thread_id: 'thread' }],
    }),
  )

  live.status('SUBSCRIBED')
  await flush()
  expect(body(1)).toMatchObject({ op: 'list_events', afterEventSeq: 8 })
  expect(state().connection).toBe('live')
  expect(state().orderedThreadIds).toEqual([])
  expect(state().threadReadStateById).toEqual({})
  live.broadcast(9)
  await flush()
  expect(fetch).toHaveBeenCalledTimes(2)

  fetch
    .mockResolvedValueOnce(response(raw, 10))
    .mockResolvedValueOnce(
      response({ events: [], hasMore: false, throughEventSeq: 10 }, 10),
    )

  live.broadcast(10, 'comment_replied', 2)
  await flush()
  expect(body(2).op).toBe('bootstrap_scope')
  expect(sdk.channel).toHaveBeenCalledTimes(1)
  window.dispatchEvent(new Event('offline'))
  expect(state().connection).toBe('offline')
  live.broadcast(12)
  fetch.mockResolvedValueOnce(response(raw, 12))
  window.dispatchEvent(new Event('online'))
  await flush()
  expect(body(3)).toMatchObject({ op: 'list_events', afterEventSeq: 10 })
  expect(body(4).op).toBe('bootstrap_scope')
  expect(sdk.channel).toHaveBeenCalledTimes(2)
  unmount()
  expect(sdk.removeChannel).toHaveBeenCalledTimes(2)
})

test('补齐断线事件失败后延时重试，进入离线状态时取消等待', async () => {
  const { fetch, state } = await start()
  const live = channel()

  fetch.mockResolvedValueOnce(failure('unexpected')).mockResolvedValueOnce(
    response(
      {
        hasMore: false,
        throughEventSeq: 11,
        events: [{ event_seq: 11, type: 'document_synced' }],
      },
      11,
    ),
  )

  live.status('SUBSCRIBED')
  await flush(999)
  expect(state().connection).toBe('offline')
  expect(fetch).toHaveBeenCalledTimes(2)
  await flush(1)
  expect(state().connection).toBe('live')
  expect(state().lastEventSeq).toBe(11)
  live.status('SUBSCRIBED')
  await flush()
  live.status('TIMED_OUT')
  await flush(2000)
  expect(fetch).toHaveBeenCalledTimes(4)
})

test('分享或协作已在刷新授权时评论正常连接不会重复续期', async () => {
  const refresh = vi.fn(async () => share)
  const { unmount } = await start(share, refresh)

  await flush(61_000)
  expect(refresh).not.toHaveBeenCalled()
  unmount()
})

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
    channel().status('SUBSCRIBED')
    await flush(5000)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(state().lastError).toBe(code)

    if (code === 'comments_disabled') {
      expect(state().accessState).toBe('read_only')

      fetch.mockResolvedValueOnce(
        response({ events: [], hasMore: false, throughEventSeq: 9 }, 9),
      )

      await flush(55000)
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
    .mockResolvedValueOnce(
      response({ events: [], hasMore: false, throughEventSeq: 9 }, 9),
    )

  channel().status('SUBSCRIBED')
  await flush(3000)
  expect(state().lastError).toBe('unauthorized')

  const onAuth = sdk.auth.onAuthStateChange

  onAuth.mock.calls[0][0]('TOKEN_REFRESHED', { access_token: 'new' })
  await flush()
  expect(state().connection).toBe('live')
  expect(state().lastError).toBeNull()
  unmount()

  expect(
    onAuth.mock.results[0].value.data.subscription.unsubscribe,
  ).toHaveBeenCalledOnce()
})

test('过期频道按退避续期，同名频道不重复订阅，销毁后忽略迟到的续期结果', async () => {
  const { fetch } = network()

  const subscription = new ResumeCommentRealtimeSubscription(
    new ResumeCommentClient(owner),
  )

  const callbacks = {
    onInvalidation: vi.fn(),
    onProtocolMismatch: vi.fn(),
    onStatusChange: vi.fn(),
  }

  const expired = { ...realtime, expiresAt: new Date(0).toISOString() }

  subscription.connect(expired, callbacks)

  let release!: (r: Response) => void

  fetch
    .mockResolvedValueOnce(failure('unexpected'))
    .mockResolvedValueOnce(response({ scopeRealtime: expired }))
    .mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve
      }),
    )

  await flush(1000)
  expect(callbacks.onStatusChange).toHaveBeenLastCalledWith('offline')
  await flush(2000)
  expect(sdk.channel).toHaveBeenCalledOnce()
  await flush(4000)
  expect(fetch).toHaveBeenCalledTimes(3)
  subscription.disconnect()
  release(response({ scopeRealtime: { ...realtime, topic: 'new' } }))
  await flush()
  expect(sdk.channel).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

test('协作者权限以会话隔离，资料读取失败后重连时以新访问令牌重新引导', async () => {
  const access = {
    kind: 'collaborator',
    role: 'viewer',
    userId: 'other',
    sessionId: 'first',
    resumeId: 'resume',
    versionId: 3,
    accessToken: 'local',
  } as const

  const { fetch, body } = network()

  fetch.mockResolvedValueOnce(failure('unexpected'))

  const wrapper = ({ children }: { children: ReactNode }) => (
    <ResumeCommentProvider access={access}>{children}</ResumeCommentProvider>
  )

  const { result, unmount } = renderHook(useResumeCommentContext, { wrapper })

  await flush()

  expect(body()).toMatchObject({
    accessKind: 'collaborator',
    accessToken: 'local',
    versionId: 3,
  })

  expect(body()).not.toHaveProperty('sessionId')
  expect(result.current.store.getState().lastError).toBe('unexpected')
  result.current.client.setAccessContext({ ...access, accessToken: 'rotated' })
  fetch.mockResolvedValueOnce(response(raw, 8))
  window.dispatchEvent(new Event('online'))
  await flush()
  expect(body(1).accessToken).toBe('rotated')
  expect(result.current.store.getState().scope?.id).toBe('scope')
  unmount()
})

test('频道切换释放旧订阅，拒绝无效序号，旧频道迟到消息不能触发新回调', () => {
  const subscription = new ResumeCommentRealtimeSubscription(
    new ResumeCommentClient(owner),
  )

  const callbacks = {
    onInvalidation: vi.fn(),
    onProtocolMismatch: vi.fn(),
    onStatusChange: vi.fn(),
  }

  subscription.connect(realtime, callbacks)

  const old = channel()

  old.broadcast(-1)
  expect(callbacks.onProtocolMismatch).toHaveBeenCalledOnce()
  subscription.connect({ ...realtime, topic: 'other' }, callbacks)
  expect(sdk.removeChannel).toHaveBeenCalledOnce()
  old.broadcast(3)
  expect(callbacks.onInvalidation).not.toHaveBeenCalled()
  channel(1).broadcast(5)

  expect(callbacks.onInvalidation).toHaveBeenCalledWith({
    schemaVersion: 1,
    type: 'comment_replied',
    eventSeq: 5,
  })

  subscription.disconnect()
})

test('离线首次进入分享不读取缓存，恢复联网后同一轮连续订阅状态合并补齐', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const { fetch, unmount, state } = await start()

  expect(fetch).not.toHaveBeenCalled()
  expect(state().connection).toBe('offline')
  online.mockReturnValue(true)
  window.dispatchEvent(new Event('online'))
  await flush()

  fetch.mockResolvedValueOnce(
    response({ events: [], hasMore: false, throughEventSeq: 8 }, 8),
  )

  const live = channel()

  live.status('SUBSCRIBED')
  live.status('SUBSCRIBED')
  await flush()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(state().connection).toBe('live')
  unmount()
})
