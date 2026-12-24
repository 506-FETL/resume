import { resumeChanges } from '@/modules/resume/application/changes'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { ResumeLabel } from '../../contracts/label'
import { TransferConflict } from '../../domain/transfer'
import { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'
import type { ResumeAppearanceConfig } from '../../contracts/schema/config/appearance'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/schema/config/appearance'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { RESUME_PERSISTED_FIELDS } from '../../contracts/persisted-fields'

type OfflineUploadInfo = { display_name: string; description?: string }

type SyncUpload = { resumeId: string; expectedOwner: string }

type AnalysisUpload = { forAnalysis: true; expectedOwner: string }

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
  const sync = options && 'resumeId' in options ? options : null

  const returning =
    options && 'forAnalysis' in options
      ? ['resume_id', 'display_name', 'updated_at', ...FORM_DATA_KEYS].join(',')
      : 'resume_id'

  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')
  if (options && user.id !== options.expectedOwner)
    throw new Error('登录状态已改变，请使用发起同步时的账号重试')

  const findExisting = async () => {
    const { data, error } = await supabase
      .from('resume_config')
      .select()
      .eq('user_id', user.id)
      .eq('resume_id', sync!.resumeId)
      .maybeSingle()

    if (error) throw error

    return data
  }

  // 安全字段白名单，避免覆盖 user_id 等安全字段
  const ALLOWED_FIELDS = [...RESUME_PERSISTED_FIELDS]
  const safeData: Record<string, unknown> = {}

  for (const key of ALLOWED_FIELDS) {
    if (key in resumeData) {
      safeData[key] = resumeData[key]
    }
  }

  if (!('template_binding' in safeData) && 'templateBinding' in resumeData) {
    safeData.template_binding = resumeData.templateBinding
  }

  const payload = {
    ...(sync ? { resume_id: sync.resumeId } : {}),
    user_id: user.id,
    type,
    ...DEFAULT_RESUME_APPEARANCE,
    ...info,
    ...safeData,
  }

  const canonical = (value: unknown): string => {
    if (value == null) return 'null'
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
    if (typeof value === 'object')
      return `{${Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`)
        .join(',')}}`

    return JSON.stringify(value)
  }

  const verifyExisting = (
    existing: Record<string, unknown> & { resume_id: string },
  ) => {
    if (
      [...new Set([...Object.keys(payload), ...RESUME_PERSISTED_FIELDS])].some(
        (key) =>
          canonical(existing[key]) !==
          canonical((payload as Record<string, unknown>)[key]),
      )
    )
      throw new TransferConflict()

    return { resume_id: existing.resume_id }
  }

  if (sync) {
    const existing = await findExisting()

    if (existing) return verifyExisting(existing)
    if ((await readSessionOwner())?.id !== user.id)
      throw new Error('登录状态已改变')
  }

  const { data, error } = await supabase
    .from('resume_config')
    .insert(payload)
    .select(returning)
    .single()
    .overrideTypes<ResumeLabel & Record<string, unknown>, { merge: false }>()

  if (error) {
    if (sync) {
      const existing = await findExisting()

      if (existing) return verifyExisting(existing)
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
