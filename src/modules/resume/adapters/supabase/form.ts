import { resumeChanges } from '@/modules/resume/application/changes'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { ResumeLabel } from '../../contracts/label'
import {
  DEFAULT_ORDER,
  FORM_DATA_KEYS,
} from '@/modules/resume/contracts/fields'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'
import type { ResumeAppearanceConfig } from '../../contracts/schema/config/appearance'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { RENDER_FIELDS } from '../../contracts/persisted-fields'
import type { VariantPersistedFields } from '../../contracts/schema/variant/types'

type OfflineUploadInfo = {
  display_name: string
  description?: string
} & Partial<VariantPersistedFields>

type SyncUpload = {
  resumeId: string
  expectedOwner: string
}

type AnalysisUpload = { forAnalysis: true; expectedOwner: string }

function uploadFields(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
  owner: string,
  sync?: SyncUpload,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    type,
    ...DEFAULT_RESUME_APPEARANCE,
    user_id: owner,
    display_name: info.display_name,
    description: info.description,
  }

  // 旧正文不能覆盖账号、编号和派生关系。
  for (const key of RENDER_FIELDS) {
    if (resumeData[key] !== undefined) fields[key] = resumeData[key]
  }

  if (!('template_binding' in fields) && 'templateBinding' in resumeData)
    fields.template_binding = resumeData.templateBinding

  if (sync) {
    fields.resume_id = sync.resumeId
    fields.parent_resume_id = info.parent_resume_id
    fields.linked_jd_text = info.linked_jd_text
    fields.derived_metadata = info.derived_metadata
    fields.derived_status = info.derived_status
  }

  return fields
}

export function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
  options: AnalysisUpload,
): Promise<ResumeLabel & Record<string, unknown>>

export function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type?: ResumeType,
  options?: SyncUpload,
): Promise<{ resume_id: string }>

export async function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType = 'default',
  options?: SyncUpload | AnalysisUpload,
) {
  const sync = options && 'resumeId' in options ? options : undefined

  const returning =
    options && 'forAnalysis' in options
      ? ['resume_id', 'display_name', 'updated_at', ...FORM_DATA_KEYS].join(',')
      : 'resume_id'

  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')
  if (options && user.id !== options.expectedOwner)
    throw new Error('登录状态已改变，请使用发起同步时的账号重试')

  const payload = uploadFields(resumeData, info, type, user.id, sync)

  if (sync && payload.order === undefined) payload.order = DEFAULT_ORDER

  const { data, error } = await supabase
    .from('resume_config')
    .insert(payload)
    .select(returning)
    .single()
    .overrideTypes<ResumeLabel & Record<string, unknown>, { merge: false }>()

  if (error) {
    // 唯一键冲突可能是上一次同步已成功，只核对本人名下的目标编号。
    if (sync && error.code === '23505') {
      const existing = await supabase
        .from('resume_config')
        .select('resume_id')
        .eq('user_id', user.id)
        .eq('resume_id', sync.resumeId)
        .maybeSingle()

      if (existing.data?.resume_id === sync.resumeId) return existing.data
    }

    throw error
  }

  resumeChanges.publish(user.id, 'created')
  notifyResumeReadChanged(data.resume_id)

  return data
}

export async function createNewResume(
  loadDefaults: (binding?: ResumeTemplateBinding) => Promise<{
    binding: ResumeTemplateBinding
    appearance: ResumeAppearanceConfig
  }>,
  info: { display_name?: string; description?: string } = {
    display_name: '简历',
    description: new Date().toLocaleDateString(),
  },
  type: ResumeType = 'default',
  options?: {
    templateBinding?: ResumeTemplateBinding
    expectedOwner?: string
    operationId?: string
    sections?: Partial<Record<(typeof FORM_DATA_KEYS)[number], unknown>>
  },
) {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  if (options?.expectedOwner && user.id !== options.expectedOwner)
    throw new Error('登录账号已改变，请重新确认创建简历')

  const { binding, appearance } = await loadDefaults(options?.templateBinding)

  if ((await readSessionOwner())?.id !== user.id)
    throw new Error('登录账号已改变，请重新确认创建简历')

  const { data, error } = await supabase
    .from('resume_config')
    .insert({
      ...options?.sections,
      ...(options?.operationId && { resume_id: options.operationId }),
      user_id: user.id,
      type,
      template_binding: binding,
      ...appearance,
      ...info,
    })
    .select('resume_id')
    .single()

  if (error) {
    throw error
  }

  if (
    !isCloudResumeId(data?.resume_id) ||
    (options?.operationId && data.resume_id !== options.operationId)
  )
    throw new Error('未收到新简历的编号，请在简历库中核对')

  resumeChanges.publish(user.id, 'created')
  notifyResumeReadChanged(data.resume_id)

  return { resume_id: data.resume_id }
}
