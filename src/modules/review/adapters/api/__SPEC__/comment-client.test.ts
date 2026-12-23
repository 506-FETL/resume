// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import {
  attachStoredAnonymousCommentIdentity,
  deriveAnonymousAvatarVisual,
  ensureAnonymousCommentIdentity,
  loadAnonymousCommentIdentity,
} from '../anonymous-identity'
import { ResumeCommentClient } from '../client'
import { isCommentError } from '../../../contracts/errors'
import {
  beginCommentPerformance,
  recordCommentPerformanceSample,
  getCommentPerformanceSnapshot,
  resetCommentPerformanceSamples,
} from '../performance/samples'
import { calculateCommentTransportOverhead } from '../performance/server-timing'
import { resolveCommentPermissions } from '@/modules/review/domain/permissions'
import {
  id,
  thread,
  raw,
  owner,
  share,
  comment,
  network,
  response,
  failure,
} from '../../../../../flows/review/threads/__SPEC__/fixtures'

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    auth: {
      onAuthStateChange: vi.fn(),
      getSession: async () => ({ data: { session: null } }),
    },
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  resetCommentPerformanceSamples()
})

test('初始化保留正文顺序、旧版里程碑和作者信息，后续请求使用解析出的评论范围', async () => {
  const { fetch, body } = network()
  const client = new ResumeCommentClient(owner)

  const reply = {
    id: 'reply',
    parent_id: id,
    author_kind: 'anonymous',
    author_anonymous_id: 'anon',
    created_at: '2026-01-02',
  }

  const deleted = {
    ...comment,
    id: 'deleted',
    deleted_at: '2026-01-02',
    created_at: '2026-01-03',
  }

  const result = response({
    ...raw,
    threads: [
      {
        ...thread,
        comments: [reply, deleted, comment],
        resolved_at: '2026-03-01',
        resolved_by_kind: 'user',
        resolved_by_id: 'me',
      },
    ],
  })

  const bytes = (await result.clone().arrayBuffer()).byteLength

  fetch
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce(response({}))
    .mockResolvedValueOnce(response({}))

  const { data, telemetry } = await client.bootstrapScope()

  expect(data.scope.nodeOrder).toEqual(['work', 'projects'])
  expect(data.version.versionName).toBe('校招')

  expect(data.threads[0].comments.map((c) => c.author.displayName)).toEqual([
    '测试用户',
    '匿名用户',
    '已删除用户',
  ])

  expect(data.threads[0].resolvedBy).toEqual(data.threads[0].comments[0].author)

  expect(telemetry).toMatchObject({
    edgeRegion: 'us-east-1',
    responseBytes: bytes,
    clientDurations: { normalize: expect.any(Number) },
  })

  await client.issueRealtimeToken()
  client.setAccessContext({ kind: 'owner', versionId: 4 })
  await client.markRead(5)
  expect(body()).toMatchObject({ resumeId: 'resume', op: 'bootstrap_scope' })

  expect(body(1)).toMatchObject({
    scopeId: 'scope',
    op: 'issue_realtime_token',
  })

  expect(body(2)).not.toHaveProperty('scopeId')
  expect(body(2)).toMatchObject({ versionId: 4, eventSeq: 5 })
})

test('分页期间切换账户和版本不会拼接新旧评论，删除的线程不再出现在结果中', async () => {
  const { fetch, body } = network()
  const client = new ResumeCommentClient(share)

  const event = {
    thread_id: thread.id,
    event_seq: 7,
    type: 'thread_created',
    sanitized_payload: { commentId: id },
    client_request_id: id,
  }

  fetch
    .mockResolvedValueOnce(
      response(
        {
          threads: [thread],
          events: [event],
          hasMore: true,
          throughEventSeq: 9,
        },
        7,
      ),
    )
    .mockResolvedValueOnce(
      response({
        events: [
          { ...event, event_seq: 8, type: 'thread_deleted' },
          { type: 'unrecognized' },
        ],
        hasMore: false,
        throughEventSeq: 9,
      }),
    )

  const pending = client.listThreads(6)

  client.setAccessContext(owner)

  const { data, eventSeq } = await pending

  expect(body()).toMatchObject({
    op: 'list_threads',
    afterEventSeq: 6,
    accessKind: 'share',
  })

  expect(body(1)).toMatchObject({
    op: 'list_events',
    afterEventSeq: 7,
    throughEventSeq: 9,
    accessKind: 'share',
    versionId: 3,
    releaseId: 'release',
  })

  expect(eventSeq).toBe(9)
  expect(data.threads).toEqual([])
  expect(data.events).toHaveLength(2)
  expect(data.events[0]).toMatchObject({ commentId: id, clientRequestId: id })
})

test('旧版列表只推进到收到的最后一个事件，拒绝停滞或超界游标', async () => {
  const { fetch } = network()
  const client = new ResumeCommentClient(owner)

  fetch
    .mockResolvedValueOnce(
      response({ events: [{ event_seq: 3, type: 'settings_changed' }] }, 12),
    )
    .mockResolvedValueOnce(response({ hasMore: true, throughEventSeq: 4 }, 3))
    .mockResolvedValueOnce(response({ hasMore: false, throughEventSeq: 4 }, 5))

  expect((await client.listEvents(2)).eventSeq).toBe(3)
  await expect(client.listEvents(3)).rejects.toThrow('游标未推进')
  await expect(client.listEvents(3)).rejects.toThrow('游标无效')
})

test('区分响应协议、重复已读记录、限流、无效正文和网络中断', async () => {
  const { fetch } = network()
  const client = new ResumeCommentClient(owner)

  fetch
    .mockResolvedValueOnce(Response.json({ ok: true, data: raw }))
    .mockResolvedValueOnce(
      response({
        ...raw,
        threadReadStates: [...raw.threadReadStates, ...raw.threadReadStates],
      }),
    )
    .mockResolvedValueOnce(failure('rate_limited'))
    .mockResolvedValueOnce(new Response('invalid'))

  await expect(client.bootstrapScope()).rejects.toThrow('评论服务协议不兼容')
  await expect(client.bootstrapScope()).rejects.toThrow('已读状态协议不兼容')

  await expect(client.bootstrapScope()).rejects.toMatchObject({
    code: 'rate_limited',
    retryAfterSeconds: 10,
  })

  await expect(client.bootstrapScope()).rejects.toThrow('暂时不可用')

  const error = await client.bootstrapScope().catch((e) => e)

  expect(isCommentError(error)).toBe(true)
  expect(error.message).toBe('无法连接评论服务')
})

test('匿名身份按版本复用，凭据轮换保留同链接身份，损坏或跨链接时清除', async () => {
  const { fetch, body } = network()
  const client = new ResumeCommentClient(share)

  expect(attachStoredAnonymousCommentIdentity(client, 3)).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
  fetch.mockResolvedValueOnce(response({ anonymousId: id }))

  const identity = await ensureAnonymousCommentIdentity(client, 3)

  expect(body().anonymousSecret).toBe(identity.secret)
  expect(identity.secret).toMatch(/^[\w-]{43}$/)
  expect(await ensureAnonymousCommentIdentity(client, 3)).toEqual(identity)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(loadAnonymousCommentIdentity(4)).toBeNull()
  client.setAccessContext({ ...share, accessToken: 'second' })
  expect(client.getAccessContext()).toMatchObject({ anonymous: identity })
  client.setAccessContext({ ...share, shareId: 'second' })
  expect(client.getAccessContext()).not.toHaveProperty('anonymous')

  const key = localStorage.key(0)!

  for (const invalid of [
    'bad json',
    JSON.stringify({ version: 1, anonymousId: id, secret: '!' }),
  ]) {
    localStorage.setItem(key, invalid)
    expect(loadAnonymousCommentIdentity(3)).toBeNull()
    expect(localStorage.getItem(key)).toBeNull()
  }

  expect(deriveAnonymousAvatarVisual(id)).toMatchObject({
    initials: '匿',
    hue: expect.any(Number),
  })
})

test('各身份只能执行相应的评论操作', () => {
  const member = {
    kind: 'collaborator',
    userId: 'me',
    sessionId: 'session',
  } as const

  const visitor = {
    kind: 'share_visitor',
    shareId: 'link',
    releaseId: 'r',
    actor: { kind: 'user', userId: 'me' },
  } as const

  expect(
    resolveCommentPermissions({ kind: 'owner', ownerUserId: 'me' }),
  ).toMatchObject({ canManageSettings: true })

  expect(
    resolveCommentPermissions({ ...member, role: 'editor' }),
  ).toMatchObject({ canModerateOwnThreads: true })

  expect(
    resolveCommentPermissions({ ...member, role: 'viewer' }),
  ).toMatchObject({ canCreate: false })

  expect(
    resolveCommentPermissions({ ...visitor, commentsEnabled: true }),
  ).toMatchObject({ canManageOwnContent: true })

  expect(
    resolveCommentPermissions({ ...visitor, commentsEnabled: false }),
  ).toMatchObject({ canCreate: false })
})

test('性能样本过滤异常值、未知字段和重复服务端计时，每个维度独立只留最近 50 次', () => {
  const timer = beginCommentPerformance('bootstrap')

  timer.countRequest()
  timer.mergeClientDurations({ normalize: NaN, fetch_headers: 120 })

  const sample = timer.end({
    serverTiming:
      'edge_total;dur=80,edge_total;dur=90,auth_local;dur=-1,unrelated;dur=3,rpc;desc=test,total;dur=45',
  })

  expect(sample).toMatchObject({
    serverDurations: { edge_total: 80, total: 45 },
    requestCount: 1,
    transportOverhead: 40,
  })

  expect(
    calculateCommentTransportOverhead({ fetch_headers: 2 }, { total: 8 }),
  ).toBe(0)

  for (let duration = -1; duration <= 60; duration++)
    recordCommentPerformanceSample({ stage: 'mutation', duration })

  recordCommentPerformanceSample({
    stage: 'mutation',
    duration: 7,
    dimensions: { edgeRegion: 'us-east-1' },
  })

  const stats = getCommentPerformanceSnapshot()

  expect(stats.filter((s) => s.stage === 'mutation')).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ count: 50, p50: 35, p95: 58, max: 60 }),
      expect.objectContaining({ edgeRegion: 'us-east-1', count: 1, p95: 7 }),
    ]),
  )

  expect(stats.find((s) => s.stage === 'normalize')).toBeUndefined()
})
