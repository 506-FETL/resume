import { z } from 'zod'
import supabase from '@/lib/transport/supabase/client'
import {
  IncompleteShareCreation,
  ShareInsertRejected,
  ShareOperationChanged,
  type PublicationTarget,
  type PublicationCheckpoint,
  SharePublishTimeout,
  type CreationSettings,
  type PublicationWrite,
} from '../../contracts/publication'
import { getDatabaseFunctionUrl } from '@/lib/transport/supabase/edge-functions'
import { resumeChanges } from '@/modules/resume/application/changes'
import type { PreparedFreeze } from '../../application/create-release'
import { toRecord } from './records'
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

  return readCheckpoint(data, target, error)
}

function readCheckpoint(
  data: unknown,
  target: Pick<PublicationTarget, 'kind'> & { versionId?: number },
  error?: unknown,
): PublicationCheckpoint | null {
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

function prepareCommand(release: ResolvedResumeShareRelease | PreparedFreeze) {
  if (!('freeze' in release)) return toShareReleaseRpcParameters(release)

  const { command, replaceOperationId } = release.freeze

  return {
    p_source_kind: 'freeze',
    p_freeze: {
      snapshot: command.snapshot,
      versionName: command.versionName,
      replaceOperationId,
    },
    p_snapshot: release.snapshot,
    p_template_manifest: release.templateManifest,
    p_display_name: release.displayName,
    p_anchor_document: release.commentAnchorDocument,
    p_document_hash: release.commentDocumentHash,
    p_projection_reference_date: release.projectionReferenceDate,
  }
}

export async function insertShareRelease(
  resumeId: string,
  release: ResolvedResumeShareRelease | PreparedFreeze,
  policy: CreationSettings & { token: string } & PublicationWrite,
  assertCurrent: (ownerId?: string) => void,
) {
  if (!policy.ownerId || !policy.operationId)
    throw new ShareInsertRejected('缺少分享操作标识，请重新打开分享')

  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (!session?.access_token) throw new ShareInsertRejected('用户未登录')

  assertCurrent(session.user.id)

  const command = {
    p_operation_id: policy.operationId,
    p_job_id: policy.jobId ?? null,
    p_from_freeze: policy.fromFreeze,
    ...prepareCommand(release),
    p_resume_id: resumeId,
    p_token: policy.token,
    p_label: policy.label,
    p_expires_at: policy.expiresAt,
    p_purpose: policy.purpose,
    p_show_phone: policy.showPhone,
    p_show_email: policy.showEmail,
    p_allow_comments: policy.allowComments,
  }

  try {
    const response = await fetch(getDatabaseFunctionUrl('resume-share'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        op: 'create_release',
        ownerId: policy.ownerId,
        password: policy.password,
        command,
      }),
      signal: AbortSignal.timeout(SHARE_PUBLISH_TIMEOUT_MS),
    })

    if (response.status === 408 || response.status === 504)
      throw new SharePublishTimeout()
    if (response.status === 409)
      throw new ShareOperationChanged('上次分享状态已变化，请重新核实')
    if (response.status >= 400 && response.status < 500)
      throw new ShareInsertRejected(
        response.status === 429
          ? '操作频繁，请稍后重试'
          : '未能创建分享，请检查版本和设置后重试',
      )
    if (!response.ok) throw new Error('未能确认分享结果')

    const data = await response.json()

    assertCurrent()

    if (data?.checkpoint) {
      const pending = readCheckpoint(
        data.checkpoint,
        'freeze' in release ? { kind: 'freeze' } : release.source,
      )

      if (!pending) throw new Error('未能核实分享操作')
      if (pending.phase === 'frozen')
        throw new IncompleteShareCreation(
          'recovered',
          pending.frozen,
          undefined,
          pending.operationId,
        )

      throw new IncompleteShareCreation(
        pending.phase === 'published' ? 'existing' : 'removed',
        undefined,
        undefined,
        pending.operationId,
        pending,
      )
    }

    const record = toRecord(data.record)

    if ('freeze' in release) resumeChanges.publish(policy.ownerId, 'version')

    return record
  } catch (error) {
    throw toPublishError(error, false)
  }
}
