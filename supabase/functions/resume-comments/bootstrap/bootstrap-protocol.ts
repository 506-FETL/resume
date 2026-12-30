import type {
  BootstrapRpcInput,
  BootstrapRpcResult,
  BootstrapAccessEnvelope,
} from './bootstrap-types.ts'
import { bootstrapProtocolError } from './bootstrap-errors.ts'

export function validateBootstrapAccess(
  access: BootstrapAccessEnvelope,
  input: BootstrapRpcInput,
) {
  if (
    access?.kind !== input.p_access_kind ||
    access.userId !== input.p_user_id ||
    !access.scopeId ||
    !access.versionId ||
    (input.p_version_id !== null && input.p_version_id !== access.versionId) ||
    (input.p_scope_id !== null && input.p_scope_id !== access.scopeId) ||
    (access.kind === 'owner' && access.ownerUserId !== input.p_user_id) ||
    (access.kind === 'share' &&
      (access.shareId !== input.p_share_id ||
        access.releaseId !== input.p_release_id ||
        access.canManageAll))
  )
    return bootstrapProtocolError('invalid_access_rpc_protocol')

  return access
}

export function validateBootstrapRpcResult(
  value: BootstrapRpcResult,
  input: BootstrapRpcInput,
): BootstrapRpcResult {
  if (
    value?.protocolVersion !== 1 ||
    value.access?.kind !== input.p_access_kind ||
    (value.status !== 'scope_missing' && value.status !== 'ok')
  )
    return bootstrapProtocolError('invalid_rpc_protocol')

  if (value.status === 'scope_missing') {
    const { repair } = value

    if (
      input.p_access_kind === 'collaborator' ||
      !repair?.snapshot ||
      (input.p_version_id !== null &&
        input.p_version_id !== repair.versionId) ||
      (input.p_resume_id !== null && input.p_resume_id !== repair.resumeId) ||
      (input.p_access_kind === 'owner' &&
        input.p_user_id !== repair.ownerUserId)
    )
      return bootstrapProtocolError('invalid_scope_repair')

    return value
  }

  const { bootstrap, eventSeq } = value
  const access = validateBootstrapAccess(value.access, input)

  if (
    !Number.isSafeInteger(eventSeq) ||
    bootstrap?.scope?.id !== access.scopeId ||
    bootstrap.scope.version_id !== access.versionId ||
    bootstrap.version?.id !== access.versionId ||
    !Array.isArray(bootstrap.threads) ||
    !Array.isArray(bootstrap.threadReadStates)
  )
    return bootstrapProtocolError('invalid_rpc_protocol')

  // 评论只需要正文节点顺序，不把锚点文档或其他可访问范围透传出去。
  const scope = {
    ...bootstrap.scope,
    anchor_document: {
      nodes: bootstrap.scope.anchor_document.nodes.map(({ nodeKey }) => ({
        nodeKey,
      })),
    },
  }

  return {
    ...value,
    bootstrap: {
      ...bootstrap,
      scope,
      accessibleScopes: [
        { ...scope, last_read_event_seq: bootstrap.lastReadEventSeq },
      ],
    },
  }
}
