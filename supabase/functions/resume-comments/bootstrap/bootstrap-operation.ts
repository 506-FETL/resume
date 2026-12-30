import type { AdminClient } from '../types.ts'
import type { CommentTimeOperation } from './bootstrap-types.ts'
import type { SupabaseAuthMode } from '../../shared/auth/supabase-auth.ts'
import { buildBootstrapInput } from './bootstrap-input.ts'
import {
  bootstrapResumeComments,
  assertCurrentSharePasswordGeneration,
  repairBootstrapScope,
} from './bootstrap-rpc.ts'
import { bootstrapProtocolError } from './bootstrap-errors.ts'
import { loadShareCommentView } from '../access/share-privacy.ts'
import { deriveScopeRealtimeTopic } from '../../shared/review/resume-comment-events.ts'

export async function handleBootstrapScope({
  admin,
  userId,
  body,
  tokenSecret,
  collaboratorSecret,
  anonymousPepper,
  realtimeSecret,
  timeOperation,
  json,
  coldStart,
  authMode,
}: {
  admin: AdminClient
  userId: string | null
  body: Record<string, unknown>
  tokenSecret: string
  collaboratorSecret: string
  anonymousPepper: string
  realtimeSecret: string
  timeOperation: CommentTimeOperation
  json: (body: unknown, status?: number) => Response
  coldStart: boolean
  authMode: SupabaseAuthMode
}): Promise<Response> {
  const bootstrapInput = await timeOperation('access_token', () =>
    buildBootstrapInput({
      userId,
      body,
      tokenSecret,
      collaboratorSecret,
      anonymousPepper,
    }),
  )

  // 数据库在同一事务内锁定并检查会话、角色和成员租约。
  let rpcInput = bootstrapInput.rpcInput
  let repaired = false

  let result = await timeOperation('rpc', () =>
    bootstrapResumeComments(admin, rpcInput),
  )

  await timeOperation('access_token', () =>
    assertCurrentSharePasswordGeneration({
      result,
      input: rpcInput,
      tokenSecret: bootstrapInput.shareTokenSecret,
    }),
  )

  if (
    result.status === 'scope_missing' &&
    (rpcInput.p_access_kind === 'owner' || rpcInput.p_access_kind === 'share')
  ) {
    const repairEnvelope = result.repair

    const canonicalScopeId = await timeOperation('repair', () =>
      repairBootstrapScope(admin, repairEnvelope),
    )

    repaired = true

    if (rpcInput.p_access_kind === 'share') {
      rpcInput = { ...rpcInput, p_scope_id: canonicalScopeId }
    }

    result = await timeOperation('rpc', () =>
      bootstrapResumeComments(admin, rpcInput),
    )

    await timeOperation('access_token', () =>
      assertCurrentSharePasswordGeneration({
        result,
        input: rpcInput,
        tokenSecret: bootstrapInput.shareTokenSecret,
      }),
    )
  }
  if (result.status !== 'ok')
    return bootstrapProtocolError('scope_missing_after_repair')

  const view =
    result.access.kind === 'share'
      ? await loadShareCommentView(
          admin,
          result.access,
          'bootstrap_scope',
          body,
        )
      : null

  const payload = view ? view.project(result.bootstrap) : result.bootstrap

  const scopeRealtime = await timeOperation('realtime_token', () =>
    deriveScopeRealtimeTopic({
      scopeId: result.bootstrap.scope.id,
      versionId: result.access.versionId,
      secret: realtimeSecret,
    }),
  )

  const bootstrapResponse = json({
    ok: true,
    protocolVersion: 1,
    meta: { authMode, repair: repaired, coldStart },
    data: { ...payload, scopeRealtime },
    eventSeq: result.eventSeq,
  })

  bootstrapResponse.headers.set('X-Comment-Auth-Mode', authMode)
  bootstrapResponse.headers.set('X-Comment-Scope-Repair', String(repaired))

  return bootstrapResponse
}
