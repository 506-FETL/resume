import { strict as assert } from 'node:assert'
import {
  signCommentToken,
  verifyCommentToken,
} from '../../../shared/review/resume-comment-auth.ts'
import { createAnonymousCommentIdentity } from '../../access/anonymous-identity.ts'
import { handleBootstrapScope } from '../../bootstrap/bootstrap-operation.ts'
import { BootstrapInternalError } from '../../bootstrap/bootstrap-errors.ts'
import { mapDatabaseError } from '../../threads/database-error.ts'
import { executeCommentMutation } from '../../threads/mutations.ts'
import {
  broadcastCommentInvalidation,
  deriveScopeRealtimeTopic,
} from '../../../shared/review/resume-comment-events.ts'
import type { AdminClient, ResolvedAccess } from '../../types.ts'
import { handleCollaborationSessionOperation } from '../collaboration-operations.ts'

const sessionId = crypto.randomUUID()
const scopeId = crypto.randomUUID()
const resumeId = crypto.randomUUID()
const userId = crypto.randomUUID()
const memberLeaseId = crypto.randomUUID()
const collaboratorSecret = crypto.randomUUID()

Deno.test('评论选区与修订冲突分别提示，数据库内部错误不泄露', () => {
  assert.equal(
    mapDatabaseError({
      code: '22023',
      message: 'invalid resume comment anchor',
    }).code,
    'invalid_selection',
  )

  assert.equal(
    mapDatabaseError({ code: 'P0409', message: 'stale_revision' }).code,
    'stale_revision',
  )

  assert.equal(mapDatabaseError({ code: '40P01' }).code, 'database_deadlock')

  assert.equal(
    mapDatabaseError({ message: 'internal' }).message,
    '评论服务暂时不可用',
  )
})

Deno.test(
  '协作凭证只核实一次，事务拒绝已退租成员，数据库错误不误报身份失效',
  async () => {
    const issuedAt = Math.floor(Date.now() / 1000)

    const accessToken = await signCommentToken(
      {
        version: 1,
        kind: 'collaborator',
        issuedAt,
        expiresAt: issuedAt + 120,
        userId,
        sessionId,
        scopeId,
        resumeId,
        versionId: 4,
        role: 'editor',
        protocolVersion: 2,
        memberLeaseId,
      },
      collaboratorSecret,
    )

    const calls: string[] = []
    let error = { code: '42501', message: 'unauthorized' }

    const admin = {
      rpc(name: string, args: Record<string, unknown>) {
        calls.push(name)
        assert.equal(args.p_member_lease_id, memberLeaseId)
        assert.equal(args.p_collaboration_protocol_version, 2)
        assert.equal(args.p_user_id, userId)

        return { error, data: null }
      },
    } as unknown as AdminClient

    const bootstrap = (account: string) =>
      handleBootstrapScope({
        admin,
        userId: account,
        body: { accessKind: 'collaborator', accessToken },
        collaboratorSecret,
        tokenSecret: 'unused',
        anonymousPepper: 'unused',
        realtimeSecret: 'unused',
        authMode: 'local_jwks',
        coldStart: false,
        timeOperation: async (_, operation) => await operation(),
        json: (data) => Response.json(data),
      })

    await assert.rejects(bootstrap(crypto.randomUUID()), {
      code: 'unauthorized',
      status: 401,
    })

    assert.equal(calls.length, 0)

    await assert.rejects(bootstrap(userId), {
      code: 'unauthorized',
      status: 401,
    })

    assert.deepEqual(calls, [
      'bootstrap_resume_comments_with_collaboration_lease_v2',
    ])

    error = { code: 'XX000', message: 'unexpected' }
    await assert.rejects(bootstrap(userId), BootstrapInternalError)
  },
)

Deno.test('创建或恢复协作不预查会话，拒绝旧协议', async () => {
  const hostLeaseId = crypto.randomUUID()
  const requested: number[] = []

  const admin = {
    from(table: string) {
      assert.ok(['resume_config', 'resume_comment_scopes'].includes(table))

      const query = {
        select(columns: string) {
          if (table === 'resume_comment_scopes') assert.equal(columns, 'id')

          return query
        },
        eq: () => query,
        is: () => query,
        maybeSingle: () => ({
          data:
            table === 'resume_config'
              ? { current_version_id: 4 }
              : { id: scopeId },
          error: null,
        }),
      }

      return query
    },
    rpc(name: string, args: Record<string, unknown>) {
      assert.equal(name, 'claim_resume_comment_collaboration_session_v2')
      assert.equal(args.p_scope_id, scopeId)
      assert.ok(!('p_allow_new_legacy_session' in args))
      requested.push(Number(args.p_protocol_version))

      return {
        data: {
          sessionId,
          resumeId,
          hostLeaseId,
          protocolVersion: args.p_protocol_version,
          expiresAt: args.p_expires_at,
        },
        error: null,
      }
    },
  } as unknown as AdminClient

  const register = (protocolVersion = 2) =>
    handleCollaborationSessionOperation({
      admin,
      userId,
      collaboratorSecret,
      op: 'register_collaboration_session',
      body: {
        sessionId,
        resumeId,
        protocolVersion,
      },
    })

  await register()
  await assert.rejects(register(1), { code: 'upgrade_required', status: 426 })
  assert.deepEqual(requested, [2])
})

Deno.test('加入只读一次正文，续期和退出各用一次 RPC', async () => {
  const ownerUserId = crypto.randomUUID()
  const expiresAt = new Date(Date.now() + 120_000).toISOString()
  const calls: string[] = []

  const admin = {
    rpc(name: string, args: Record<string, unknown>) {
      calls.push(name)
      assert.equal(args.p_user_id, userId)
      assert.equal(args.p_member_lease_id, memberLeaseId)
      assert.equal(args.p_protocol_version, 2)

      return {
        error: null,
        data: name.startsWith('release_')
          ? true
          : {
              userId,
              ownerUserId,
              sessionId,
              scopeId,
              memberLeaseId,
              versionId: 4,
              role: 'editor',
              protocolVersion: 2,
              expiresAt,
            },
      }
    },
    from(table: string) {
      calls.push(table)

      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          assert.equal(value, column === 'user_id' ? ownerUserId : resumeId)

          return query
        },
        maybeSingle: () => ({
          error: null,
          data: {
            document_data: 'cv',
            heads: [],
            document_version: 3,
            updated_at: expiresAt,
          },
        }),
      }

      return query
    },
  } as unknown as AdminClient

  const run = (
    op:
      | 'join_collaboration_session'
      | 'renew_collaboration_session'
      | 'leave_collaboration_session',
  ) =>
    handleCollaborationSessionOperation({
      admin,
      userId,
      collaboratorSecret,
      op,
      body: { sessionId, resumeId, memberLeaseId, protocolVersion: 2 },
    })

  const joined = await run('join_collaboration_session')

  assert.ok('bootstrap' in joined)
  assert.equal(joined.bootstrap.documentData, 'cv')

  const renewed = await run('renew_collaboration_session')

  assert.ok('accessToken' in renewed)

  const token = await verifyCommentToken(
    renewed.accessToken,
    'collaborator',
    collaboratorSecret,
  )

  assert.equal(token.scopeId, scopeId)
  assert.equal(token.memberLeaseId, memberLeaseId)
  assert.equal(token.expiresAt, Math.floor(Date.parse(expiresAt) / 1000))

  assert.deepEqual(await run('leave_collaboration_session'), {
    sessionId,
    revoked: true,
    protocolVersion: 2,
  })

  assert.deepEqual(calls, [
    'claim_resume_comment_collaboration_member_v2',
    'automerge_documents',
    'renew_resume_comment_collaboration_member_v2',
    'release_resume_comment_collaboration_member_v2',
  ])
})

Deno.test('首次匿名评论经限流创建身份，关闭评论后禁止创建', async () => {
  const requestId = crypto.randomUUID()
  const shareId = crypto.randomUUID()
  const calls: string[] = []

  const access = {
    kind: 'share',
    scope: { id: scopeId },
    share: { id: shareId },
    userId: null,
    versionId: 4,
    canWrite: true,
  } as ResolvedAccess

  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: () => ({ data: null, error: null }),
  }

  const admin = {
    from: () => query,
    rpc(name: string, args: Record<string, unknown>) {
      calls.push(name)
      assert.equal(args.p_share_id, shareId)

      if (name === 'check_resume_comment_rate_limit')
        return { data: 0, error: null }

      assert.equal(args.p_request_id, requestId)
      assert.equal(args.p_scope_id, scopeId)

      return { data: { eventSeq: 5 }, error: null }
    },
  } as unknown as AdminClient

  const create = () =>
    createAnonymousCommentIdentity({
      req: new Request('https://example.invalid/'),
      admin,
      access,
      anonymousPepper: crypto.randomUUID(),
      body: { requestId, anonymousSecret: 'A'.repeat(43) },
      success: (_, eventSeq) => Response.json({ eventSeq }),
    })

  assert.deepEqual(await (await create()).json(), { eventSeq: 5 })
  access.canWrite = false
  await assert.rejects(create(), { code: 'comments_disabled', status: 403 })

  assert.deepEqual(calls, [
    'check_resume_comment_rate_limit',
    'create_resume_comment_anonymous_identity_v2',
  ])
})

Deno.test('评论已读一次提交游标，无需请求回执', async () => {
  const threadId = crypto.randomUUID()
  const calls: unknown[] = []

  const admin = {
    rpc(name: string, args: Record<string, unknown>) {
      assert.equal(name, 'mark_resume_comment_read')
      assert.equal(args.p_actor_id, userId)
      assert(!('p_request_id' in args))
      calls.push(args.p_thread_id)

      return { data: { eventSeq: args.p_event_seq }, error: null }
    },
  } as unknown as AdminClient

  for (const op of ['mark_read', 'mark_thread_read'] as const) {
    const response = await executeCommentMutation({
      req: new Request('https://example.invalid/'),
      admin,
      op,
      body: { threadId, eventSeq: 3 },
      access: {
        kind: 'owner',
        actorId: userId,
        actorKind: 'user',
        actorKey: 'user:' + userId,
        scope: { id: scopeId },
      } as ResolvedAccess,
      anonymousPepper: '',
      realtimeSecret: '',
      timeOperation: async (_, run) => await run(),
      success: (row) => Response.json(row),
    })

    assert.deepEqual(await response.json(), { eventSeq: 3 })
  }

  assert.deepEqual(calls, [null, threadId])
})

Deno.test(
  '评论更新只通知当前版本频道，订阅只需要频道名和到期时间',
  async () => {
    const access = { scopeId, versionId: 4, secret: collaboratorSecret }
    const topic = await deriveScopeRealtimeTopic(access)

    assert.deepEqual(Object.keys(topic).sort(), ['expiresAt', 'topic'])

    const calls: string[] = []

    await broadcastCommentInvalidation({
      ...access,
      eventSeq: 2,
      type: 'thread_created',
      admin: {
        channel(name) {
          calls.push(name)

          return {
            async httpSend(event, payload) {
              assert.equal(event, 'invalidate')
              assert.deepEqual(payload, { eventSeq: 2, type: 'thread_created' })
            },
            async unsubscribe() {},
          }
        },
      },
    })

    assert.deepEqual(calls, [topic.topic])
  },
)
