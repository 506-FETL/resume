// @vitest-environment jsdom
import { afterEach, expect, expectTypeOf, test, vi } from 'vitest'
import {
  failure,
  id,
  network,
  owner,
  response,
  share,
} from '@/flows/review/threads/__SPEC__/fixtures'
import { isCommentError } from '@/modules/review/contracts/errors'
import type { CommentDocumentSyncInput } from '@/modules/review/contracts/session'
import { createCommentSession } from '../comments'
import { syncOwnerWorkingDocument } from '../working-document'

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    auth: {
      onAuthStateChange: vi.fn(),
      getSession: async () => ({ data: { session: null } }),
    },
  },
}))

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

test('每个面板独立管理身份和订阅，首次写入才创建身份，轮换令牌复用同版本凭据', async () => {
  const { fetch, body } = network()
  const visitor = createCommentSession(share)
  const editor = createCommentSession(owner)

  expectTypeOf(visitor.client).not.toHaveProperty('setAnonymousCredential')
  expectTypeOf(visitor.client).not.toHaveProperty('createAnonymousIdentity')
  expectTypeOf(visitor.client).not.toHaveProperty('issueRealtimeToken')
  expect(visitor.createUpdates()).not.toBe(visitor.createUpdates())
  await editor.prepareActor()
  expect(fetch).not.toHaveBeenCalled()

  fetch.mockResolvedValueOnce(response({ anonymousId: id }))
  await visitor.prepareActor()
  expect(body().op).toBe('create_anonymous_identity')

  const identity = { id, secret: body().anonymousSecret }

  visitor.updateAccess({ ...share, accessToken: 'rotated' })
  await visitor.prepareActor()

  expect(visitor.client.getAccessContext()).toMatchObject({
    accessToken: 'rotated',
    anonymous: identity,
  })

  visitor.updateAccess({ ...share, versionId: 4, commentsEnabled: false })
  expect(visitor.client.getAccessContext()).toMatchObject({ anonymous: null })

  await expect(visitor.prepareActor()).rejects.toMatchObject({
    code: 'comments_disabled',
    message: '当前分享已关闭评论',
  })

  expect(createCommentSession(share).client.getAccessContext()).toMatchObject({
    anonymous: identity,
  })

  expect(editor.client.getAccessContext()).toEqual(owner)
  expect(fetch).toHaveBeenCalledOnce()
})

test('发布前的同步只允许过期修订由调用方重读，其他错误保留请求回执', async () => {
  const { fetch, body } = network()
  const projectionReferenceDate = '2026-12-22'

  const input: CommentDocumentSyncInput = {
    projectionReferenceDate,
    anchorDocument: { version: 1, projectionReferenceDate, nodes: [] },
    documentHash: 'hash',
    expectedDocumentRevision: 5,
  }

  fetch
    .mockResolvedValueOnce(failure('stale_document'))
    .mockResolvedValueOnce(failure('unauthorized', '访问已失效'))
    .mockRejectedValueOnce(new Error('offline'))

  await expect(
    syncOwnerWorkingDocument('first', input),
  ).resolves.toBeUndefined()

  expect(body()).toMatchObject({
    op: 'sync_working_document',
    accessKind: 'owner',
    resumeId: 'first',
    ...input,
  })

  const denied = await syncOwnerWorkingDocument('second', input).catch(
    (error: unknown) => error,
  )

  expect(isCommentError(denied)).toBe(true)

  expect(denied).toMatchObject({
    name: 'ResumeCommentClientError',
    code: 'unauthorized',
    message: '访问已失效',
    requestId: body(1).requestId,
    retryAfterSeconds: 10,
  })

  expect(body(1).resumeId).toBe('second')
  expect(isCommentError({ code: 'stale_document' })).toBe(false)

  await expect(syncOwnerWorkingDocument('second', input)).rejects.toMatchObject(
    {
      code: 'unexpected',
      message: '无法连接评论服务',
    },
  )

  expect(fetch).toHaveBeenCalledTimes(3)
})
