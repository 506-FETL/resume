import { z } from 'zod'
import { measureSave } from '@/lib/diagnostics'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { normalizeResumeType } from '../../contracts/schema/resume-type'
import supabase from '@/lib/transport/supabase/client'

const savedResume = z.object({
  resume_id: z.string(),
  updated_at: z.iso.datetime({ offset: true }).nullable(),
  display_name: z.string().nullable(),
  description: z.string().nullable(),
  type: z.string().transform(normalizeResumeType).nullable(),
})

interface DocumentPayload {
  document_data: string
  heads: string[]
  document_version: number
  metadata: Record<string, unknown>
}

export type CommitDocument = (input: {
  p_resume_id: string
  p_user_id: string
  p_document: DocumentPayload
  p_config: Record<string, unknown>
  p_expected_heads: string[] | null
  p_expected_updated_at?: string | null
}) => PromiseLike<{
  data: unknown
  error: { code: string } | null
  progress?: Record<string, unknown>
}>

export interface CloudDocumentWrite {
  config: Record<string, unknown>
  expectedUpdatedAt?: string | null
  commit?: CommitDocument
}

const save: CommitDocument = (input) =>
  supabase.rpc('save_resume_document', input)

export async function saveResumeDocument(
  resumeId: string,
  owner: string,
  document: DocumentPayload,
  expectedHeads: string[] | null,
  { config, expectedUpdatedAt, commit = save }: CloudDocumentWrite,
) {
  return measureSave(async () => {
    const { data, error, progress } = await commit({
      p_resume_id: resumeId,
      p_user_id: owner,
      p_document: document,
      p_config: config,
      p_expected_heads: expectedHeads,
      p_expected_updated_at: expectedUpdatedAt,
    })

    if (error) {
      if (error.code === 'PS409')
        throw new Error('保存依据已变化，请刷新核对后再保存。')
      if (error.code === '40001')
        throw new Error('简历已在其他位置更新，请重新加载后再保存')
      if (error.code === '42501')
        throw new Error('当前账号无法保存这份简历，请检查登录状态')

      throw new Error('未能确认简历已保存，请重试', { cause: error })
    }

    const changed = Object.keys(config).length > 0
    const { data: record } = savedResume.safeParse(data)

    if (record?.resume_id !== resumeId || (changed && !record.updated_at))
      throw new Error('未收到这份简历的保存结果，请重试')

    if (changed) {
      const { display_name, updated_at } = record

      notifyResumeReadChanged(
        resumeId,
        display_name !== null && updated_at
          ? { owner, label: { resume_id: resumeId, display_name, updated_at } }
          : undefined,
      )
    }

    return { ...record, progress }
  })
}
