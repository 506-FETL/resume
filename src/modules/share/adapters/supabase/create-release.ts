import { z } from 'zod'
import supabase from '@/lib/transport/supabase/client'
import {
  ShareInsertRejected,
  ShareOperationChanged,
  type PublicationTarget,
  type PublicationCheckpoint,
  SharePublishTimeout,
  type CreationSettings,
  type PublicationWrite,
} from '../../contracts/publication'
import type { ResolvedResumeShareRelease } from '../../contracts/share.types'
import {
  SHARE_PUBLISH_TIMEOUT_MS,
  toPublishError,
  toShareReleaseRpcParameters,
} from './release-publication'

export function generateToken() {
  // 64 位十六进制随机串（两段 uuid 去横线拼接），足够长以抵抗枚举
  return (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')
}

const checkpointSchema = z.discriminatedUnion('phase', [
  z.strictObject({ phase: z.literal('none') }),
  z.object({ phase: z.literal('other-job') }),
  z.object({ phase: z.literal('removed'), operationId: z.uuid() }),
  z.object({
    phase: z.literal('published'),
    operationId: z.uuid(),
    shareId: z.uuid(),
    label: z.string().nullable(),
    createdAt: z.iso.datetime({ offset: true }),
    active: z.boolean(),
    archivedAt: z.iso.datetime({ offset: true }).nullable(),
    expiresAt: z.iso.datetime({ offset: true }).nullable(),
    passwordPending: z.boolean(),
    settingsRevision: z.int().nonnegative(),
  }),
  z.object({
    phase: z.literal('frozen'),
    operationId: z.uuid(),
    displayName: z.string().nullable(),
    versionId: z.int().positive(),
    versionNo: z.int().positive(),
    versionLabel: z.string().min(1),
    versionCreatedAt: z.iso.datetime({ offset: true }),
  }),
])

export async function inspectShareCreation(
  target: PublicationTarget,
): Promise<PublicationCheckpoint | null> {
  const { data, error } = await supabase.rpc('inspect_share_creation', {
    p_owner_id: target.ownerId,
    p_resume_id: target.resumeId,
    p_job_id: target.jobId ?? null,
    p_target_kind: target.kind,
    p_version_id: target.kind === 'history' ? target.versionId : null,
  })

  const result = checkpointSchema.safeParse(data)

  if (error || !result.success)
    throw new Error('未能核实上次分享，请稍后重试', {
      cause: error ?? result.error,
    })

  const checkpoint = result.data

  if (checkpoint.phase === 'other-job')
    throw new Error('这个版本有未完成的投递，请回原岗位核实')
  if (checkpoint.phase === 'none') return null
  if (checkpoint.phase !== 'frozen') return checkpoint

  const { phase, operationId, displayName, ...version } = checkpoint

  if (
    target.kind === 'current' ||
    (target.kind === 'history' && target.versionId !== version.versionId)
  )
    throw new Error('投递版本已变化，请重新选择')

  return {
    phase,
    operationId,
    displayName,
    frozen: { kind: 'history', ...version },
  }
}

export async function acknowledgeShareCreation(
  operationId: string,
  phase: 'published' | 'removed',
  settingsRevision: number | null,
) {
  const { error } = await supabase.rpc('acknowledge_share_creation', {
    p_operation_id: operationId,
    p_phase: phase,
    p_expected_revision: settingsRevision,
  })

  if (error) throw error
}

export async function insertShareRelease(
  resumeId: string,
  release: ResolvedResumeShareRelease,
  policy: CreationSettings & { token: string } & PublicationWrite,
) {
  if (
    !policy.ownerId ||
    !policy.operationId ||
    typeof policy.fromFreeze !== 'boolean'
  )
    throw new ShareInsertRejected('缺少分享操作标识，请重新打开分享')

  const controller = new AbortController()
  let timedOut = false

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, SHARE_PUBLISH_TIMEOUT_MS)

  try {
    const { data, error, status } = await supabase
      .rpc('create_resume_share_release_tracked', {
        p_owner_id: policy.ownerId,
        p_operation_id: policy.operationId,
        p_job_id: policy.jobId ?? null,
        p_from_freeze: policy.fromFreeze,
        ...toShareReleaseRpcParameters(release),
        p_resume_id: resumeId,
        p_token: policy.token,
        p_label: policy.label,
        p_expires_at: policy.expiresAt,
        p_purpose: policy.purpose,
        p_show_phone: policy.showPhone,
        p_show_email: policy.showEmail,
        p_allow_comments: policy.allowComments,
        p_activate: policy.activate,
      })
      .abortSignal(controller.signal)

    if (status === 408 || status === 504) throw new SharePublishTimeout()

    if (error) {
      if (['PS409', '23505'].includes(error.code))
        throw new ShareOperationChanged('上次分享状态已变化，请重新核实')
      if (status >= 400 && status < 500 && status !== 409)
        throw new ShareInsertRejected(toPublishError(error, false).message, {
          cause: error,
        })

      throw error
    }

    if (typeof data !== 'string' || !data) throw new Error('未收到链接编号')

    return data
  } catch (error) {
    throw toPublishError(error, timedOut)
  } finally {
    globalThis.clearTimeout(timeoutId)
  }
}
