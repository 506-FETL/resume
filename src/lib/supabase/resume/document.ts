import { measureSave } from '@/lib/diagnostics'
import { z } from 'zod'
import { notifyResumeReadChanged } from '@/lib/resume-read-events'
import { normalizeResumeType } from '@/lib/schema/resume/resume-type'
import supabase from '../client'

const savedResume = z.object({
  resume_id: z.string(),
  updated_at: z.iso.datetime({ offset: true }).nullable(),
  display_name: z.string().nullable(),
  description: z.string().nullable(),
  type: z.string().transform(normalizeResumeType).nullable(),
})

export interface ResumeDocumentWrite {
  config: Record<string, unknown>
  expectedUpdatedAt?: string | null
}

export async function saveResumeDocument(
  resumeId: string,
  owner: string,
  document: {
    document_data: string
    heads: string[]
    document_version: number
    metadata: Record<string, unknown>
  },
  expectedHeads: string[] | null,
  { config, expectedUpdatedAt }: ResumeDocumentWrite,
) {
  return measureSave(async () => {
    const { data, error } = await supabase.rpc('save_resume_document', {
      p_resume_id: resumeId,
      p_user_id: owner,
      p_document: document,
      p_config: config,
      p_expected_heads: expectedHeads,
      p_expected_updated_at: expectedUpdatedAt,
    })

    if (error) {
      if (error.code === '40001')
        throw new Error('简历已在其他位置更新，请重新加载后再保存')
      if (error.code === '42501')
        throw new Error('当前账号无法保存这份简历，请检查登录状态')

      throw new Error('未能确认简历已保存，请重试', { cause: error })
    }

    const result = savedResume.safeParse(data)
    const changed = Object.keys(config).length > 0

    if (
      !result.success ||
      result.data.resume_id !== resumeId ||
      (changed && !result.data.updated_at)
    )
      throw new Error('未收到这份简历的保存结果，请重试')

    if (changed) {
      const { display_name, updated_at } = result.data

      notifyResumeReadChanged(
        resumeId,
        display_name !== null && updated_at
          ? { owner, label: { resume_id: resumeId, display_name, updated_at } }
          : undefined,
      )
    }

    return result.data
  })
}
