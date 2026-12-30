import { corsPreflightResponse } from '../shared/http/cors.ts'
import { createRequestContext } from '../shared/http/request-context.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import {
  authenticateSupabaseUser,
  SupabaseAuthenticationError,
} from '../shared/auth/supabase-auth.ts'
import { UUID, BUCKET } from './constants.ts'
import { cleanupDeletedSubmissionFiles, readCleanupOwner } from './cleanup.ts'
import { readSubmissionMaterial } from './read.ts'
import { validateSubmissionFile } from '../shared/submission/submission-file.ts'

const UNCONFIRMED = '未能确认保存结果'

export async function handleSubmissionRequest(request: Request) {
  if (request.method === 'OPTIONS') return corsPreflightResponse()

  const headers = createRequestContext(
    request,
    'job-submissions',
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

  if (request.method !== 'POST') return respond({ error: '请求无效' }, 400)

  const url = Deno.env.get('SUPABASE_URL') ?? ''

  const admin = createClient(
    url,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  )

  const cleanup = (owner: string) =>
    cleanupDeletedSubmissionFiles(
      owner,
      async () => {
        const { data, error } = await admin.rpc(
          'pending_deleted_submission_files',
          { p_owner: owner },
        )

        if (error) throw error

        return data
      },
      (paths) => admin.storage.from(BUCKET).remove(paths),
    )

  if (new URL(request.url).pathname.endsWith('/cleanup')) {
    const owner = await readCleanupOwner(
      request,
      Deno.env.get('BACKEND_MAINTENANCE_TOKEN') ?? '',
    )

    if (!owner) return respond({ error: '请求无效' }, 403)

    const ok = await cleanup(owner)

    return respond({ ok }, ok ? 200 : 503)
  }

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

    if (action === 'delete-jobs') {
      const ids = input.ids

      if (
        !Array.isArray(ids) ||
        !ids.length ||
        !ids.every((value) => typeof value === 'string' && UUID.test(value))
      )
        return respond({ error: '岗位编号无效' }, 400)

      const { data, error } = await admin.rpc('delete_tracker_jobs', {
        p_owner: userId,
        p_job_ids: ids,
      })

      if (error) throw error
      if (data.queued) await cleanup(userId)

      return respond({ deleted: data.deleted })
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
      input.reason != null &&
      (typeof input.reason !== 'string' || input.reason.length > 1000)
    )
      return respond({ error: '更正原因不能超过 1000 字' }, 400)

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

    if (action === 'correct-details') {
      const { submittedOn, channel, note } = input

      const { data, error } = await admin.rpc('update_job_submission_details', {
        p_user_id: userId,
        p_id: id,
        p_input: { submittedOn, channel, note },
        p_reason: String(input.reason ?? '').trim(),
      })

      if (error) throw error

      return respond(data)
    }

    if (kind === 'file') {
      // 私有桶写入前确认岗位归属。正文来源直接由事务按账号读取。
      const { data: job, error } = await admin
        .from('company')
        .select('id')
        .eq('id', jobId)
        .eq('user_id', userId)
        .maybeSingle()

      if (error) throw error
      if (!job) return respond({ error: '岗位不存在' }, 404)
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

    const { data, error, status } = await admin.rpc(
      'save_job_submission_material',
      {
        p_user_id: userId,
        p_id: id,
        p_job_id: jobId,
        p_input: {
          submittedOn: input.submittedOn,
          channel: input.channel,
          note: input.note,
        },
        p_material: material,
        p_correct: action === 'correct-material',
        p_reason: String(input.reason ?? '').trim(),
      },
    )

    // 只清理已明确拒绝或未引用的新对象，连接中断时不能删除可能已留档的原件。
    if (
      uploadedPath &&
      (data?.unusedUpload || (error && status >= 400 && status < 500))
    ) {
      await admin.storage
        .from(BUCKET)
        .remove([uploadedPath])
        .catch(() => null)
    }
    if (error) throw error
    if (!data?.id) return respond({ error: UNCONFIRMED }, 503)

    return respond(data)
  } catch (error) {
    if (error instanceof SupabaseAuthenticationError)
      return respond({ error: '请重新登录' }, 401)

    const message =
      error instanceof Error
        ? error.message
        : String((error as { message?: string })?.message ?? '')

    const known: Record<string, string> = {
      active_process_conflict:
        '这家公司已有进行中的岗位，请先结束该流程，或修改公司的并行规则。',
      submission_already_recorded:
        '这个岗位已经记录过投递，请刷新后查看或更正原记录。',
      submission_needs_resolution: '请先从历史记录中选择本岗位的投递留档。',
      submission_already_selected: '已经选定其他投递留档，请刷新后查看。',
      material_original_missing: '这条投递没有原件可更正。',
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
