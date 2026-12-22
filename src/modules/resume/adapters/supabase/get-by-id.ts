import {
  isCloudResumeId,
  ResumeNotFoundError,
} from '@/modules/resume/domain/identity'
import { readResumeListTemplateBinding } from '@/modules/template/domain/list-binding'
import { readOwnedResumeRow } from './read-owned-row'
import { getCurrentUser } from '@/modules/identity/adapters/supabase/profile'
import { ensureCloudResumeTemplateBinding } from '@/modules/template/adapters/supabase/template-binding'

export async function getResumeById<T = Record<string, unknown>>(
  id: string,
  selector = '*',
) {
  if (!isCloudResumeId(id)) throw new ResumeNotFoundError()

  const user = await getCurrentUser()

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
