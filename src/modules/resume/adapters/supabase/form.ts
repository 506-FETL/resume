import { resumeChanges } from '@/modules/resume/application/changes'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { ResumeLabel } from '../../contracts/label'
import {
  DEFAULT_ORDER,
  FORM_DATA_KEYS,
} from '@/modules/resume/contracts/fields'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import type { ResumeAppearanceConfig } from '../../contracts/schema/config/appearance'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import supabase from '@/lib/transport/supabase/client'
import { accountIdentity } from '@/modules/identity/store/account'
import { RENDER_FIELDS } from '../../contracts/persisted-fields'
import type { VariantPersistedFields } from '../../contracts/schema/variant/types'
import { assertCreatedResumeId, mayHaveCommitted } from './write-result'

type OfflineUploadInfo = {
  display_name: string
  description?: string
} & Partial<VariantPersistedFields>

type UploadTarget = {
  resumeId: string
  expectedOwner: string
}

function uploadFields(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    type,
    ...DEFAULT_RESUME_APPEARANCE,
    order: DEFAULT_ORDER,
    display_name: info.display_name,
    description: info.description,
    parent_resume_id: info.parent_resume_id,
    linked_jd_text: info.linked_jd_text,
    derived_metadata: info.derived_metadata,
    derived_status: info.derived_status,
  }

  // 旧正文不能覆盖账号、编号和派生关系。
  for (const key of RENDER_FIELDS) {
    if (resumeData[key] !== undefined) fields[key] = resumeData[key]
  }

  if (!('template_binding' in fields) && 'templateBinding' in resumeData)
    fields.template_binding = resumeData.templateBinding

  return fields
}

export function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
  options: UploadTarget & { forAnalysis: true },
): Promise<ResumeLabel & Record<string, unknown>>

export function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
  options: UploadTarget,
): Promise<{ resume_id: string }>

export async function uploadOfflineResumeToCloud(
  resumeData: Record<string, unknown>,
  info: OfflineUploadInfo,
  type: ResumeType,
  options: UploadTarget & { forAnalysis?: true },
) {
  const returning = options.forAnalysis
    ? ['resume_id', 'display_name', 'updated_at', ...FORM_DATA_KEYS].join(',')
    : 'resume_id'

  const { userId } = accountIdentity.getState()

  if (!userId) throw new Error('用户未登录')
  if (userId !== options.expectedOwner)
    throw new Error('登录状态已改变，请使用发起同步时的账号重试')

  return insertResume<ResumeLabel & Record<string, unknown>>(
    userId,
    uploadFields(resumeData, info, type),
    options.resumeId,
    returning,
  )
}

export async function insertResume<
  Row extends { resume_id: string } = { resume_id: string },
>(
  userId: string,
  fields: Record<string, unknown>,
  operationId?: string,
  returning = 'resume_id',
) {
  const { data, error, status } = await supabase
    .from('resume_config')
    .insert({ ...fields, user_id: userId, resume_id: operationId })
    .select(returning)
    .single<Row>()

  let saved = data

  if (error) {
    if (error.code === '42501')
      throw new Error('没有权限创建这份云端简历', { cause: error })
    if (!operationId || (error.code !== '23505' && !mayHaveCommitted(status)))
      throw error

    const existing = await supabase
      .from('resume_config')
      .select(returning)
      .eq('user_id', userId)
      .eq('resume_id', operationId)
      .maybeSingle<Row>()

    if (!existing.data) throw error

    saved = existing.data
  }

  assertCreatedResumeId(saved?.resume_id, operationId)

  resumeChanges.publish(userId, 'created')
  notifyResumeReadChanged(saved.resume_id)

  return saved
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
  const { userId } = accountIdentity.getState()

  if (!userId) throw new Error('用户未登录')

  if (options?.expectedOwner && userId !== options.expectedOwner)
    throw new Error('登录账号已改变，请重新确认创建简历')

  const { binding, appearance } = await loadDefaults(options?.templateBinding)

  const { resume_id } = await insertResume(
    userId,
    {
      ...options?.sections,
      type,
      template_binding: binding,
      ...appearance,
      ...info,
    },
    options?.operationId,
  )

  return { resume_id }
}
