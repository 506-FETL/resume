import type { ResumeAppearancePatch } from '../../contracts/schema/config/appearance'
import type { ResumeType } from '../../contracts/schema/resume-type'
import { checkedResumeSection, type ResumeSection } from '../../domain/section'
import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/contracts/identity'
import {
  readResumeListTemplateBinding,
  type ResolveTemplateBinding,
} from '@/modules/resume/contracts/schema/template-binding'
import { readOwnedResumeRow } from './read-owned-row'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { ensureCloudResumeTemplateBinding } from '@/modules/resume/adapters/supabase/template-binding'

async function readSelection(id: string, selector: string) {
  if (!isCloudResumeId(id)) throw new ResumeNotFoundError()

  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  const data = await readOwnedResumeRow(id, user.id, selector)

  return { data, ownerId: user.id }
}

// 只读摘要不需要模板目录，也不触发旧简历补写。
async function readProjection<T = Record<string, unknown>>(
  id: string,
  selector: string,
) {
  return (await readSelection(id, selector)).data as T
}

export type ReadResumeContent = <T = Record<string, unknown>>(
  id: string,
  selector: string,
) => Promise<T>

export function bindResumeContentReader(
  resolveBinding: ResolveTemplateBinding,
  mode: 'read-only' | 'repair' = 'repair',
): ReadResumeContent {
  return async function readContent<T>(id: string, selector: string) {
    const { data, ownerId } = await readSelection(id, selector)

    if (
      'template_binding' in data &&
      !readResumeListTemplateBinding(data.template_binding)
    ) {
      // 工作台自动展示预览时，不能因读取旧简历改变它的编辑时间。
      if (mode === 'read-only') {
        data.template_binding = await resolveBinding(data.template_binding)

        return data as T
      }

      data.template_binding = await ensureCloudResumeTemplateBinding(
        resolveBinding,
        id,
        ownerId,
        data.template_binding,
      )

      // 补齐模板会推进 updated_at，恢复时正文和时间必须来自同一行。
      if ('updated_at' in data)
        return (await readOwnedResumeRow(id, ownerId, selector)) as T
    }

    return data as T
  }
}

export function readCloudResumeType(id: string) {
  return readProjection<{ type: ResumeType }>(id, 'type')
}

export function readCloudResumeRevision(id: string) {
  return readProjection<{ updated_at: string | null }>(id, 'updated_at')
}

export function readCloudResumeAppearance(id: string) {
  return readProjection<
    ResumeAppearancePatch & {
      parent_resume_id: string | null
      display_name: string | null
      updated_at: string | null
    }
  >(id, 'spacing,font,theme,display_name,updated_at,parent_resume_id')
}

export function readCloudResumeJobDescription(id: string) {
  return readProjection<{ linked_jd_text: string | null }>(id, 'linked_jd_text')
}

export function readCloudResumeMetadata(id: string) {
  return readProjection(
    id,
    'resume_id,display_name,description,type,created_at,updated_at',
  )
}

export function readCloudVariantMetadata(id: string) {
  return readProjection(id, 'derived_metadata')
}

export async function readCloudResumeSection(
  id: string,
  section: ResumeSection,
) {
  return readProjection(id, checkedResumeSection(section))
}
