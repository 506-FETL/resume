import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import { UUID, BUCKET } from './constants.ts'

interface SubmissionMaterialRow {
  material_kind: string
  file_path: string
  file_name: string
  [key: string]: unknown
}

export async function readSubmissionMaterial({
  admin,
  userId,
  input,
  id,
  action,
  respond,
  headers,
}: {
  admin: SupabaseClient
  userId: string
  input: Record<string, unknown>
  id: string
  action: 'material' | 'download'
  respond: (body: unknown, status?: number) => Response
  headers: Headers
}): Promise<Response> {
  if (input.revisionId != null && !UUID.test(String(input.revisionId)))
    return respond({ error: '历史编号无效' }, 400)

  const fields =
    action === 'download' ? 'material_kind,file_path,file_name' : '*'

  let row: SubmissionMaterialRow

  if (input.revisionId != null) {
    const revisionFields =
      action === 'download'
        ? 'material_kind:before_snapshot->>material_kind,file_path:before_snapshot->>file_path,file_name:before_snapshot->>file_name'
        : 'before_snapshot'

    const { data, error } = await admin
      .from('job_submission_revisions')
      .select(
        `${revisionFields},job_submissions!inner(user_id,company!inner(user_id))`,
      )
      .eq('id', input.revisionId)
      .eq('submission_id', id)
      .eq('user_id', userId)
      .eq('job_submissions.user_id', userId)
      .eq('job_submissions.company.user_id', userId)
      .maybeSingle<
        SubmissionMaterialRow & { before_snapshot: SubmissionMaterialRow }
      >()

    if (error) throw error
    if (!data) return respond({ error: '更正历史不存在' }, 404)

    row = action === 'download' ? data : data.before_snapshot
  } else {
    const { data, error } = await admin
      .from('job_submissions')
      .select(`${fields},company!inner(user_id)`)
      .eq('id', id)
      .eq('user_id', userId)
      .eq('company.user_id', userId)
      .maybeSingle<SubmissionMaterialRow>()

    if (error) throw error
    if (!data) return respond({ error: '投递记录不存在' }, 404)

    row = data
  }

  if (action === 'download') {
    if (row.material_kind !== 'file')
      return respond({ error: '没有文件材料' }, 400)

    const { data, error: downloadError } = await admin.storage
      .from(BUCKET)
      .download(row.file_path)

    if (downloadError) throw downloadError

    // functions-js decodes DOCX MIME as text; use its binary response contract.
    headers.set('Content-Type', 'application/octet-stream')

    headers.set(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(row.file_name)}`,
    )

    return new Response(data, { headers })
  }

  return respond({
    submittedOn: row.submitted_on,
    channel: row.channel,
    note: row.note,
    kind: row.material_kind,
    snapshot: row.snapshot,
    templateManifest: row.template_manifest,
    projectionReferenceDate: row.projection_reference_date,
    jdText: row.jd_text,
    jdUpdatedAt: row.jd_updated_at,
    fileName: row.file_name,
    fileMime: row.file_mime,
    fileSize: row.file_size,
  })
}
