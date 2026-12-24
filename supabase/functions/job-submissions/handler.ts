import { corsPreflightResponse, isOriginAllowed } from '../shared/http/cors.ts'
import { createRequestContext } from '../shared/http/request-context.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import {
  authenticateSupabaseUser,
  SupabaseAuthenticationError,
} from '../shared/auth/supabase-auth.ts'
import { UUID, BUCKET } from './constants.ts'
import { cleanupDeletedSubmissionFiles } from './cleanup.ts'
import { readSubmissionMaterial } from './read.ts'
import { saveSubmissionMaterial, UNCONFIRMED } from './save-material.ts'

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

      const result = await cleanupDeletedSubmissionFiles(
        userId,
        async () => {
          const { data, error } = await admin.rpc(
            'pending_deleted_submission_files',
            {
              p_owner: userId,
            },
          )

          if (error) throw error

          return data
        },
        (paths) => admin.storage.from(BUCKET).remove(paths),
      )

      return respond(result)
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
      action !== 'record' &&
      action !== 'correct-material' &&
      action !== 'correct-details' &&
      action !== 'resolve'
    )
      return respond({ error: '操作无效' }, 400)

    if (action === 'resolve') {
      const jobId = String(input.jobId ?? '')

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

    return await saveSubmissionMaterial({
      admin,
      userId,
      id,
      action,
      input,
      form,
      respond,
    })
  } catch (error) {
    if (error instanceof SupabaseAuthenticationError)
      return respond({ error: '请重新登录' }, 401)

    const message =
      error instanceof Error
        ? error.message
        : String((error as { message?: string })?.message ?? '')

    const known: Record<string, string> = {
      tracker_board_conflict: '目标列已变化，请取消并重新拖动。',
      invalid_board_placement: '目标位置无效，请取消并重新拖动。',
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
