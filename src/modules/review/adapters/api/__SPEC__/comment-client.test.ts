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
  id,
  thread,
  raw,
  owner,
  share,
  comment,
  network,
  response,
  failure,
} from '@/modules/review/flows/threads/__SPEC__/fixtures'

vi.mock('@/lib/transport/supabase/client', async () => ({
  default: await import('@/modules/review/flows/threads/__SPEC__/client'),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  localStorage.clear()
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

  fetch
    .mockResolvedValueOnce(result)
    .mockResolvedValueOnce(response({}))
    .mockResolvedValueOnce(response({}))

  const { data } = await client.bootstrapScope()

  expect(data.scope.nodeOrder).toEqual(['work', 'projects'])
  expect(data.version.versionName).toBe('校招')

  expect(data.threads[0].comments.map((c) => c.author.displayName)).toEqual([
    '测试用户',
    '匿名用户',
    '已删除用户',
  ])

  expect(data.threads[0].resolvedBy).toEqual(data.threads[0].comments[0].author)

  await client.markRead(4)
  client.setAccessContext({ kind: 'owner', versionId: 4 })
  await client.markRead(5)
  expect(body()).toMatchObject({ resumeId: 'resume', op: 'bootstrap_scope' })

  expect(body(1)).toMatchObject({
    scopeId: 'scope',
    op: 'mark_read',
  })

  expect(body(2)).not.toHaveProperty('scopeId')
  expect(body(2)).toMatchObject({ versionId: 4, eventSeq: 5 })
  expect(body(2)).not.toHaveProperty('requestId')
})

test('版本列表重读时同一简历仍接收已请求的新活动评论范围', async () => {
  const { fetch, body } = network()
  const client = new ResumeCommentClient(owner)

  fetch.mockResolvedValueOnce(response(raw)).mockResolvedValueOnce(response({}))

  const loading = client.bootstrapScope()

  client.setAccessContext({ ...owner })
  await loading
  await client.markRead(1)
  expect(body(1)).toMatchObject({ scopeId: 'scope' })
})

test('区分响应不完整、限流、无效正文和网络中断', async () => {
  const { fetch } = network()
  const client = new ResumeCommentClient(owner)

  fetch
    .mockResolvedValueOnce(Response.json({ ok: true, data: {} }))
    .mockResolvedValueOnce(failure('rate_limited'))
    .mockResolvedValueOnce(new Response('invalid'))

  await expect(client.bootstrapScope()).rejects.toThrow('数据不完整')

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
  expect(body()).not.toHaveProperty('requestId')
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
