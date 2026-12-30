import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { validateSubmissionFile } from '../shared/submission/submission-file.ts'
import { validBoardPlacement } from './board-placement.ts'
import { UUID, BUCKET } from './constants.ts'

// 只接受数据库明确返回的参数、约束、权限和业务拒绝。传输失败时事务可能尚未完成。
const DATABASE_REJECTIONS = new Set([
  '22023',
  '22P02',
  '23503',
  '23505',
  '23514',
  '42501',
  '40001',
  'P0001',
  'PS409',
])

export const UNCONFIRMED = '保存未能确认，请保留本次操作编号后重试'

function isRevisionTime(value: unknown) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    ) &&
    Number.isFinite(Date.parse(value))
  )
}

async function removeUnusedUpload(
  admin: SupabaseClient,
  userId: string,
  id: string,
  path: string,
) {
  // 原件可在两次查询之间移入历史，必须先读当前原件，再查历史。
  const current = await admin
    .from('job_submissions')
    .select('id')
    .eq('user_id', userId)
    .eq('id', id)
    .eq('file_path', path)
    .limit(1)

  if (current.error || current.data?.length !== 0) return

  const history = await admin
    .from('job_submission_revisions')
    .select('id')
    .eq('user_id', userId)
    .eq('submission_id', id)
    .eq('before_snapshot->>file_path', path)
    .limit(1)

  if (history.error || history.data?.length !== 0) return

  await admin.storage.from(BUCKET).remove([path])
}

export async function saveSubmissionMaterial({
  admin,
  userId,
  id,
  action,
  input,
  form,
  respond,
}: {
  admin: SupabaseClient
  userId: string
  id: string
  action: 'record' | 'correct-material'
  input: Record<string, unknown>
  form: FormData
  respond: (body: unknown, status?: number) => Response
}) {
  const jobId = String(input.jobId ?? '')
  const kind = input.materialKind

  if (
    !UUID.test(jobId) ||
    typeof kind !== 'string' ||
    !['pending', 'platform', 'file'].includes(kind)
  )
    return respond({ error: '岗位或材料来源无效' }, 400)
  if (action === 'correct-material' && kind === 'pending')
    return respond({ error: '请选择更正后的原件' }, 400)
  if (
    kind === 'platform' &&
    (typeof input.resumeId !== 'string' ||
      !UUID.test(input.resumeId) ||
      (input.versionId != null &&
        (!Number.isSafeInteger(input.versionId) ||
          Number(input.versionId) <= 0)))
  )
    return respond({ error: '简历版本无效' }, 400)

  const currentResume = kind === 'platform' && input.versionId == null

  // 旧客户端的同号重放应先由数据库核实。未提供修订的新请求会被写入约束拒绝。
  if (
    action === 'record' &&
    currentResume &&
    input.sourceUpdatedAt !== undefined &&
    !isRevisionTime(input.sourceUpdatedAt)
  )
    return respond({ error: '简历版本无效，请重新选择。' }, 400)

  if (
    action === 'correct-material' &&
    (typeof input.operationId !== 'string' ||
      !UUID.test(input.operationId) ||
      input.operationId.toLowerCase() === id.toLowerCase() ||
      (input.expectedSupplementedAt !== null &&
        !isRevisionTime(input.expectedSupplementedAt)) ||
      (currentResume && !isRevisionTime(input.sourceUpdatedAt)))
  )
    return respond({ error: '无法确认更正编号或版本，请刷新页面后重试' }, 409)

  if (
    action === 'record' &&
    (!Number.isSafeInteger(input.expected_workflow_revision) ||
      Number(input.expected_workflow_revision) < 0)
  )
    return respond(
      {
        code: 'workflow_revision_conflict',
        error: '请刷新岗位后重新记录投递。',
      },
      409,
    )

  const placement = action === 'record' ? input.boardPlacement : null

  if (
    placement != null &&
    !validBoardPlacement(placement, jobId, input.expected_workflow_revision)
  )
    return respond({ error: '目标位置无效，请取消并重新拖动。' }, 400)

  // 上传前先核对归属，保存事务会在锁内再核对。
  const { data: job, error: ownershipError } = await admin
    .from('company')
    .select('id')
    .eq('id', jobId)
    .eq('user_id', userId)
    .maybeSingle()

  if (ownershipError) throw ownershipError
  if (!job) return respond({ error: '岗位不存在' }, 404)

  if (action === 'correct-material') {
    const { data: original, error: originalError } = await admin
      .from('job_submissions')
      .select('material_kind')
      .eq('id', id)
      .eq('job_id', jobId)
      .eq('user_id', userId)
      .maybeSingle()

    if (originalError) throw originalError
    if (!original) return respond({ error: '投递记录不存在' }, 404)
    if (original.material_kind === 'pending')
      return respond({ error: '这条投递没有原件可更正' }, 409)
  }

  let uploadedPath: string | null = null
  let material: Record<string, unknown> = { kind }

  if (kind === 'platform') {
    material = {
      kind,
      resumeId: input.resumeId,
      versionId: input.versionId ?? null,
    }
  } else if (kind === 'file') {
    const file = form.get('file')

    if (!(file instanceof File) || file.name.length > 255)
      return respond({ error: '请选择有效原文件' }, 400)

    const checked = await validateSubmissionFile(file)
    const path = `${userId}/${id}/${crypto.randomUUID()}.${checked.extension}`

    const { error } = await admin.storage
      .from(BUCKET)
      .upload(path, checked.bytes, {
        contentType: checked.mime,
        upsert: false,
      })

    if (error) throw error

    uploadedPath = path
    material = {
      kind,
      path,
      name: file.name,
      mime: checked.mime,
      size: file.size,
      hash: checked.hash,
    }
  }

  const { data, error } = await admin.rpc(
    placement ? 'save_board_job_submission' : 'save_job_submission_material',
    {
      p_user_id: userId,
      p_id: id,
      p_job_id: jobId,
      p_input:
        action === 'correct-material'
          ? {
              operationId: input.operationId,
              expectedSupplementedAt: input.expectedSupplementedAt,
              sourceUpdatedAt: currentResume ? input.sourceUpdatedAt : null,
            }
          : {
              ...(currentResume && input.sourceUpdatedAt !== undefined
                ? { sourceUpdatedAt: input.sourceUpdatedAt }
                : {}),
              expectedWorkflowRevision: input.expected_workflow_revision,
              submittedOn: input.submittedOn ?? null,
              channel: input.channel ?? null,
              note: input.note ?? null,
            },
      p_material: material,
      ...(placement
        ? { p_placement: placement }
        : {
            p_supplement: action === 'correct-material',
            p_replace: action === 'correct-material',
            p_reason:
              action === 'correct-material' ? String(input.reason).trim() : '',
          }),
    },
  )

  if (
    error
      ? !DATABASE_REJECTIONS.has(error.code)
      : data?.id !== id.toLowerCase() ||
        data.user_id !== userId ||
        data.job_id !== jobId.toLowerCase()
  )
    return respond({ error: UNCONFIRMED }, 503)

  if (uploadedPath)
    await removeUnusedUpload(admin, userId, id, uploadedPath).catch(() => {
      // 清理失败保留文件，不能改变这次投递的结果。
    })

  if (error) throw error

  return respond(data)
}
