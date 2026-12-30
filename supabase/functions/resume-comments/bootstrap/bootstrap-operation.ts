import type { AdminClient } from '../types.ts'
import { buildBootstrapInput } from './bootstrap-input.ts'
import {
  bootstrapResumeComments,
  assertResolvedSharePasswordGeneration,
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
  anonymousPepper,
  realtimeSecret,
  json,
}: {
  admin: AdminClient
  userId: string | null
  body: Record<string, unknown>
  tokenSecret: string
  anonymousPepper: string
  realtimeSecret: string
  json: (body: unknown, status?: number) => Response
}): Promise<Response> {
  const { rpcInput, shareTokenSecret } = await buildBootstrapInput({
    userId,
    body,
    tokenSecret,
    anonymousPepper,
  })

  async function load(input: typeof rpcInput) {
    const result = await bootstrapResumeComments(admin, input)

    await assertResolvedSharePasswordGeneration({
      input,
      sharePasswordHash: result.access.sharePasswordHash,
      tokenSecret: shareTokenSecret,
    })

    return result
  }

  let result = await load(rpcInput)

  // 历史版本可能还没有评论范围。按该版本快照补建后，重新核实分享权限。
  if (result.status === 'scope_missing') {
    const id = await repairBootstrapScope(admin, result.repair)

    result = await load(
      rpcInput.p_access_kind === 'share'
        ? { ...rpcInput, p_scope_id: id }
        : rpcInput,
    )
  }

  if (result.status !== 'ok')
    return bootstrapProtocolError('scope_missing_after_repair')

  const { bootstrap, access, eventSeq } = result

  const view =
    access.kind === 'share'
      ? await loadShareCommentView(admin, access, 'bootstrap_scope', body)
      : null

  const scopeRealtime = await deriveScopeRealtimeTopic({
    scopeId: bootstrap.scope.id,
    versionId: access.versionId,
    secret: realtimeSecret,
  })

  const payload = view ? view.project(bootstrap) : bootstrap

  return json({
    ok: true,
    protocolVersion: 1,
    data: { ...payload, scopeRealtime },
    eventSeq,
  })
}
