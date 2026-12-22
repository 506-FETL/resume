import { notifyWorkspaceChanges } from '@/modules/workspace/adapters/changes'
import type {
  ResumeTemplateBinding,
  ResumeType,
} from '@/modules/resume/contracts/snapshot'
import type { ResumeLabel } from '../../contracts/label'
import { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/domain/identity'
import { toTemplateBinding } from '@/modules/template/domain/binding'
import { getDefaultTemplateSelection } from '@/modules/template/adapters/source/default-selection'
import { resolveTemplate } from '@/modules/template/application/runtime/resolve-template'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import { DEFAULT_RESUME_APPEARANCE } from '@/modules/resume/contracts/snapshot'
import supabase from '@/lib/transport/supabase/client'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'
import { RESUME_PERSISTED_FIELDS } from '../../contracts/persisted-fields'
import { ensureCloudResumeTemplateBinding } from '@/modules/template/adapters/supabase/template-binding'

export async function getAllResumesFromUser() {
  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登陆')

  const { data, error } = await supabase
    .from('resume_config')
    .select(
      'id,resume_id,created_at,updated_at,type,display_name,description,parent_resume_id,linked_jd_text,derived_metadata,derived_status,template_binding',
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  return Promise.all(
    data.map(async (resume) => {
      const templateBinding = await ensureCloudResumeTemplateBinding(
        resume.resume_id,
        user.id,
        resume.template_binding,
      )

      return { ...resume, template_binding: templateBinding, templateBinding }
    }),
  )
}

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

  const user = await getCurrentUser()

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
      throw new Error(
        '本地与已同步的云端内容不同，已保留本地简历。请核对两份内容后再处理。',
      )

    return { resume_id: existing.resume_id }
  }

  if (sync) {
    const existing = await findExisting()

    if (existing) return verifyExisting(existing)
    if ((await getCurrentUser())?.id !== user.id)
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

  notifyWorkspaceChanges(user.id, 'versions', 'weeklyEdits')
  notifyResumeReadChanged(data.resume_id)

  return data
}

export async function createNewResume(
  info: { display_name?: string; description?: string } = {
    display_name: '简历',
    description: new Date().toLocaleDateString(),
  },
  type: ResumeType = 'default',
  options?: {
    templateBinding?: ResumeTemplateBinding
    expectedOwner?: string
    sections?: Partial<Record<(typeof FORM_DATA_KEYS)[number], unknown>>
  },
) {
  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登陆')

  if (options?.expectedOwner && user.id !== options.expectedOwner)
    throw new Error('登录账号已改变，请重新确认创建简历')

  const binding =
    options?.templateBinding ??
    toTemplateBinding((await getDefaultTemplateSelection()).template)

  const definition = await resolveTemplate(resumeTemplateSource, binding)

  const { data, error } = await supabase
    .from('resume_config')
    .insert({
      ...options?.sections,
      user_id: user.id,
      type,
      template_binding: binding,
      ...definition.appearanceDefaults,
      ...info,
    })
    .select('resume_id')
    .single()

  if (error) {
    throw error
  }

  if (!isCloudResumeId(data?.resume_id))
    throw new Error('未收到新简历的编号，请在简历库中核对')

  notifyWorkspaceChanges(user.id, 'versions', 'weeklyEdits')
  notifyResumeReadChanged(data.resume_id)

  return { resume_id: data.resume_id }
}

/**
 * 删除简历
 * @param id 标识值
 * @param by 按哪个列删除，默认 'resume_id'
 */
export async function deleteResume(
  id: string,
  by: 'resume_id' | 'id' = 'resume_id',
) {
  if (by === 'resume_id' && !isCloudResumeId(id))
    throw new ResumeNotFoundError()

  const user = await getCurrentUser()

  if (!user) throw new Error('用户未登陆')

  const { error } = await supabase
    .from('resume_config')
    .delete()
    .eq(by, id)
    .eq('user_id', user.id)

  if (error) {
    throw error
  }

  notifyWorkspaceChanges(
    user.id,
    'jobs',
    'ats',
    'trend',
    'versions',
    'weeklyEdits',
  )

  notifyResumeReadChanged(by === 'resume_id' ? id : undefined)

  return true
}

/** @deprecated 使用 deleteResume(id, 'id') 替代 */
export const deleteResumeFromId = (id: string) => deleteResume(id, 'id')

export async function deleteOwnedResumes(ownerId: string, ids: string[]) {
  if (!ids.length || !ids.every(isCloudResumeId))
    throw new ResumeNotFoundError()

  const user = await getCurrentUser()

  if (user?.id !== ownerId) throw new Error('登录状态已改变')

  const { data, error } = await supabase
    .from('resume_config')
    .delete()
    .eq('user_id', ownerId)
    .in('resume_id', ids)
    .select('resume_id')

  if (error) throw error

  if (data.length)
    notifyWorkspaceChanges(
      ownerId,
      'jobs',
      'ats',
      'trend',
      'versions',
      'weeklyEdits',
    )

  // 权限或记录发生变化时，成功响应也可能没有删除全部目标。
  return data.map(({ resume_id }) => {
    notifyResumeReadChanged(resume_id)

    return resume_id
  })
}
