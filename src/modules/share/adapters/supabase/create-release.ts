import supabase from '@/lib/transport/supabase/client'
import {
  ShareInsertRejected,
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

function prepareCommand(release: ResolvedResumeShareRelease | PreparedFreeze) {
  if (!('freeze' in release)) return toShareReleaseRpcParameters(release)

  return {
    p_source_kind: 'freeze',
    p_freeze: release.freeze,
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
      throw new ShareInsertRejected('分享版本已变化，请重新选择')
    if (response.status >= 400 && response.status < 500)
      throw new ShareInsertRejected(
        response.status === 429
          ? '操作频繁，请稍后重试'
          : '未能创建分享，请检查版本和设置后重试',
      )
    if (!response.ok) throw new Error('未能确认分享结果')

    const data = await response.json()

    assertCurrent()

    const record = toRecord(data.record)

    if ('freeze' in release) resumeChanges.publish(policy.ownerId, 'version')

    return { ...record, replayed: data.replayed === true }
  } catch (error) {
    throw toPublishError(error, false)
  }
}
