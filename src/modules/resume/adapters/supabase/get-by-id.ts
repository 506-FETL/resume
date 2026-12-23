import type { ResumeAppearancePatch } from '../../contracts/schema/config/appearance'
import type { ResumeType } from '../../contracts/schema/resume-type'
import { checkedResumeSection, type ResumeSection } from '../../domain/section'
import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import { readResumeListTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { readOwnedResumeRow } from './read-owned-row'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { ensureCloudResumeTemplateBinding } from '@/modules/resume/adapters/supabase/template-binding'

export async function getResumeById<T = Record<string, unknown>>(
  id: string,
  selector = '*',
) {
  if (!isCloudResumeId(id)) throw new ResumeNotFoundError()

  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  const data = await readOwnedResumeRow(id, user.id, selector)

  if ('template_binding' in data) {
    const needsBinding = !readResumeListTemplateBinding(data.template_binding)

    data.template_binding = await ensureCloudResumeTemplateBinding(
      id,
      user.id,
      data.template_binding,
    )

    // 补齐模板会推进 updated_at，恢复时正文和时间必须来自同一行。
    if (needsBinding && 'updated_at' in data)
      return (await readOwnedResumeRow(id, user.id, selector)) as T
  }

  return data as T
}

export function readCloudResume(id: string) {
  return getResumeById(id)
}

export function checkCloudResume(id: string) {
  return getResumeById(id, 'resume_id')
}

export function readCloudResumeType(id: string) {
  return getResumeById<{ type: ResumeType }>(id, 'type')
}

export function readCloudResumeRevision(id: string) {
  return getResumeById<{ updated_at: string | null }>(id, 'updated_at')
}

export function readCloudResumeAppearance(id: string) {
  return getResumeById<
    ResumeAppearancePatch & {
      parent_resume_id: string | null
      display_name: string | null
      updated_at: string | null
    }
  >(id, 'spacing,font,theme,display_name,updated_at,parent_resume_id')
}

export function readCloudResumeJobDescription(id: string) {
  return getResumeById<{ linked_jd_text: string | null }>(id, 'linked_jd_text')
}

export function readCloudResumeMetadata(id: string) {
  return getResumeById(
    id,
    'resume_id,display_name,description,type,created_at,updated_at',
  )
}

export function readCloudVariantMetadata(id: string) {
  return getResumeById(id, 'derived_metadata')
}

export async function readCloudResumeSection(
  id: string,
  section: ResumeSection,
) {
  return getResumeById(id, checkedResumeSection(section))
}
