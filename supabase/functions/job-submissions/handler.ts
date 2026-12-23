import { corsPreflightResponse, isOriginAllowed } from '../shared/http/cors.ts'
import { createRequestContext } from '../shared/http/request-context.ts'
import {
  createClient,
  type SupabaseClient,
} from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import {
  authenticateSupabaseUser,
  SupabaseAuthenticationError,
} from '../shared/auth/supabase-auth.ts'
import { UUID, BUCKET } from './constants.ts'
import { readSubmissionMaterial } from './read.ts'
import { validateSubmissionFile } from '../shared/submission/submission-file.ts'

// 只接受数据库明确返回的参数、约束、权限和业务拒绝。传输失败时事务可能尚未完成。
const DATABASE_REJECTIONS = new Set([
  '22023',
  '22P02',
  '23503',
  '23505',
  '23514',
  '42501',
  'P0001',
  'PS409',
])

const UNCONFIRMED = '保存未能确认，请保留本次操作编号后重试'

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

export async function handleSubmissionRequest(request: Request) {
  if (request.method === 'OPTIONS')
    return corsPreflightResponse(request, 'allowlist')

  const headers = createRequestContext(
    request,
    'job-submissions',
    'allowlist',
  ).responseHeaders()

  headers.set('Cache-Control', 'no-store')

  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...Object.fromEntries(headers),
        'Content-Type': 'application/json',
      },
    })

  if (request.method !== 'POST' || !isOriginAllowed(request, 'allowlist'))
    return respond({ error: '请求无效' }, 400)

  const url = Deno.env.get('SUPABASE_URL') ?? ''

  const admin = createClient(
    url,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )

  try {
    const { userId } = await authenticateSupabaseUser({
      request,
      client: admin,
      supabaseUrl: url,
    })

    if (!userId) return respond({ error: '请先登录' }, 401)

    // Stream-bound multipart before parsing, including clients without Content-Length.
    const reader = request.body?.getReader()
    const chunks: Uint8Array[] = []
    let size = 0

    if (!reader) return respond({ error: '请求为空' }, 400)

    while (true) {
      const { done, value } = await reader.read()

      if (done) break

      size += value.byteLength

      if (size > 11 * 1024 * 1024) {
        await reader.cancel()

        return respond({ error: '文件须为 10 MB 以内' }, 413)
      }

      chunks.push(value)
    }

    const bodyRequest = new Request(request.url, {
      method: 'POST',
      headers: request.headers,
      body: new Blob(chunks.map((chunk) => new Uint8Array(chunk).buffer)),
    })

    const form = await bodyRequest.formData()

    let input: Record<string, unknown>

    try {
      input = JSON.parse(String(form.get('input') ?? '{}'))
    } catch {
      return respond({ error: '请求内容无效' }, 400)
    }

    if (!input || typeof input !== 'object' || Array.isArray(input))
      return respond({ error: '请求内容无效' }, 400)

    const id = String(input.id ?? '')
    const action = input.action

    if (action === 'cleanup-deleted-files') {
      if (input.ownerId !== userId || form.has('file'))
        return respond({ error: '请核对当前账号。' }, 403)

      try {
        const pending = async () => {
          const { data, error } = await admin.rpc(
            'pending_deleted_submission_files',
            {
              p_owner: userId,
            },
          )

          if (
            error ||
            !Array.isArray(data) ||
            !data.every(
              (path) =>
                typeof path === 'string' && path.startsWith(userId + '/'),
            )
          )
            throw new Error('未能确认待清理文件')

          return data as string[]
        }

        const paths = await pending()

        if (!paths.length) return respond({ pending: false })

        const { error } = await admin.storage.from(BUCKET).remove(paths)

        return respond({
          pending: Boolean(error) || (await pending()).length > 0,
        })
      } catch {
        // 删除岗位已提交。清理失败保留队列，不把业务结果改成删除失败。
        return respond({ pending: true })
      }
    }

    if (!UUID.test(id)) return respond({ error: '记录编号无效' }, 400)

    if (action === 'material' || action === 'download')
      return await readSubmissionMaterial({
        admin,
        userId,
        input,
        id,
        action,
        respond,
        headers,
      })

    if (
      typeof action !== 'string' ||
      !['record', 'correct-material', 'correct-details', 'resolve'].includes(
        action,
      )
    )
      return respond({ error: '操作无效' }, 400)

    const jobId = String(input.jobId ?? '')
    const kind = input.materialKind

    if (action === 'resolve') {
      if (!UUID.test(jobId)) return respond({ error: '岗位编号无效' }, 400)

      const { data, error } = await admin.rpc('resolve_job_submission', {
        p_user_id: userId,
        p_job_id: jobId,
        p_id: id,
      })

      if (error) throw error

      return respond(data)
    }

    const isCorrection =
      action === 'correct-material' || action === 'correct-details'

    if (
      isCorrection &&
      (typeof input.reason !== 'string' ||
        !input.reason.trim() ||
        input.reason.length > 1000)
    )
      return respond({ error: '请填写 1000 字以内的更正原因' }, 400)

    if (
      action !== 'correct-details' &&
      (!UUID.test(jobId) ||
        typeof kind !== 'string' ||
        !['pending', 'platform', 'file'].includes(kind))
    )
      return respond({ error: '岗位或材料来源无效' }, 400)
    if (action === 'correct-material' && kind === 'pending')
      return respond({ error: '请选择更正后的原件' }, 400)
    if (
      input.submittedOn != null &&
      (typeof input.submittedOn !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(input.submittedOn) ||
        Number.isNaN(new Date(input.submittedOn).getTime()) ||
        new Date(input.submittedOn).toISOString().slice(0, 10) !==
          input.submittedOn)
    )
      return respond({ error: '投递日期无效' }, 400)
    if (
      (input.channel != null &&
        (typeof input.channel !== 'string' || input.channel.length > 200)) ||
      (input.note != null &&
        (typeof input.note !== 'string' || input.note.length > 4000))
    )
      return respond({ error: '渠道或备注过长' }, 400)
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

    if (action === 'correct-details') {
      const expected = input.expected

      if (
        input.ownerId !== userId ||
        !expected ||
        typeof expected !== 'object' ||
        !['submittedOn', 'channel', 'note'].every(
          (key) => Object.hasOwn(input, key) && Object.hasOwn(expected, key),
        )
      )
        return respond({ error: '请重新读取投递详情后再更正。' }, 409)

      const { data, error } = await admin.rpc('update_job_submission_details', {
        p_user_id: userId,
        p_id: id,
        p_input: {
          expected,
          submittedOn: input.submittedOn ?? null,
          channel: input.channel ?? null,
          note: input.note ?? null,
        },
        p_reason: String(input.reason).trim(),
      })

      if (error) throw error

      return respond(data)
    }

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

    // Ownership before accepting/uploading bytes. The RPC checks again under lock.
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

    const { data, error } = await admin.rpc('save_job_submission_material', {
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
              expectedWorkflowRevision: input.expected_workflow_revision,
              submittedOn: input.submittedOn ?? null,
              channel: input.channel ?? null,
              note: input.note ?? null,
            },
      p_material: material,
      p_supplement: action === 'correct-material',
      p_replace: action === 'correct-material',
      p_reason:
        action === 'correct-material' ? String(input.reason).trim() : '',
    })

    if (error ? !DATABASE_REJECTIONS.has(error.code) : !data?.id)
      return respond({ error: UNCONFIRMED }, 503)

    if (uploadedPath)
      await removeUnusedUpload(admin, userId, id, uploadedPath).catch(() => {
        // 清理失败保留文件，不能改变这次投递的结果。
      })

    if (error) throw error

    return respond(data)
  } catch (error) {
    if (error instanceof SupabaseAuthenticationError)
      return respond({ error: '请重新登录' }, 401)

    const message =
      error instanceof Error
        ? error.message
        : String((error as { message?: string })?.message ?? '')

    const known: Record<string, string> = {
      workflow_revision_conflict:
        '岗位流程已有更新，请核对最新进度后重新记录投递。',
      active_process_conflict:
        '这家公司已有进行中的岗位，请先结束该流程，或修改公司的并行规则。',
      submission_details_changed: '投递详情已变化，请重新打开并核对后再更正。',
      submission_already_recorded:
        '这个岗位已经记录过投递，请刷新后查看或更正原记录。',
      submission_needs_resolution: '请先从历史记录中选择本岗位的投递留档。',
      submission_already_selected: '已经选定其他投递留档，请刷新后查看。',
      material_original_missing: '这条投递没有原件可更正。',
      invalid_correction_operation: '更正编号无效，请刷新页面后重试。',
      correction_operation_conflict:
        '该编号已用于其他更正，请刷新页面后核对原件。',
      material_correction_stale: '投递原件已有更新，请刷新页面后核对原件。',
      material_correction_superseded:
        '本次更正已保存，此后原件又有更正，请刷新页面核对。',
      material_source_changed: '云端简历已更新，请核对当前内容后重新保存。',
    }

    if (known[message])
      return respond(
        {
          error: known[message],
          code: message,
          conflictJobId:
            message === 'active_process_conflict'
              ? (error as { details?: string }).details
              : undefined,
        },
        409,
      )

    const conflict = /conflict|already_saved/.test(message)
    const denied = /not_found|unauthorized/.test(message)
    const invalid = /template_missing|invalid|文件|PDF|DOCX/.test(message)

    return respond(
      {
        error: conflict
          ? '记录已保存且内容不同，请刷新后查看'
          : denied
            ? '记录不存在或无权访问'
            : /template_missing/.test(message)
              ? '指定模板版本不可用，请保留表单并重试'
              : invalid
                ? message
                : UNCONFIRMED,
      },
      conflict ? 409 : denied ? 403 : invalid ? 400 : 503,
    )
  }
}
