import { strict as assert } from 'node:assert'
import { signCommentToken } from '../../../shared/review/resume-comment-auth.ts'
import { createAnonymousCommentIdentity } from '../../access/anonymous-identity.ts'
import { handleBootstrapScope } from '../../bootstrap/bootstrap-operation.ts'
import { BootstrapInternalError } from '../../bootstrap/bootstrap-errors.ts'
import type { AdminClient, ResolvedAccess } from '../../types.ts'
import { handleCollaborationSessionOperation } from '../collaboration-operations.ts'

const sessionId = crypto.randomUUID()
const scopeId = crypto.randomUUID()
const resumeId = crypto.randomUUID()
const userId = crypto.randomUUID()
const memberLeaseId = crypto.randomUUID()
const collaboratorSecret = crypto.randomUUID()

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

Deno.test(
  '新会话不再携带旧协议开关，恢复时按原协议交给数据库核实',
  async () => {
    const hostLeaseId = crypto.randomUUID()
    const requested: number[] = []
    let existing: { protocol_version: 1 } | null = null

    const admin = {
      from(table: string) {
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
                : table === 'resume_comment_scopes'
                  ? { id: scopeId }
                  : existing,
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

    const register = () =>
      handleCollaborationSessionOperation({
        admin,
        userId,
        collaboratorSecret,
        op: 'register_collaboration_session',
        body: {
          sessionId,
          resumeId,
          protocolVersion: 2,
          supportedProtocolVersions: [1, 2],
        },
      })

    await register()
    existing = { protocol_version: 1 }
    await register()
    assert.deepEqual(requested, [2, 1])
  },
)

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
