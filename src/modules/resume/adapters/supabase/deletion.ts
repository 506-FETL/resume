import type { ResumeDeletionImpact } from '../../contracts/deletion'
import { accountIdentity } from '@/modules/identity/store/account'
import { resumeChanges } from '../../application/changes'
import { notifyResumeReadChanged } from '../../application/read-events'
import { isCloudResumeId, ResumeNotFoundError } from '../../contracts/identity'
import supabase from '@/lib/transport/supabase/client'

export async function readResumeDeletionImpact(ids: string[]) {
  const { data, error } = await supabase.rpc('prepare_resume_deletion', {
    p_resume_ids: ids,
  })

  if (error || !data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('无法读取关联数据，请重试。')

  const impact = new Map<string, ResumeDeletionImpact>()

  for (const id of ids) {
    const item = data[id]

    if (!item) continue

    if (
      ![item.versions, item.shares, item.comments, item.jobs].every(
        (count) => Number.isSafeInteger(count) && count >= 0,
      )
    )
      throw new Error('无法核实关联数据，请重试。')

    impact.set(id, item)
  }

  return impact
}

export async function deleteOwnedResumes(ids: string[]): Promise<string[]> {
  if (!ids.every(isCloudResumeId)) throw new ResumeNotFoundError()

  const owner = accountIdentity.getState().userId

  if (!owner) throw new Error('请先登录')

  const { data, error } = await supabase.rpc('delete_confirmed_resumes', {
    p_resume_ids: ids,
  })

  if (error) throw error
  if (!Array.isArray(data) || data.some((id) => !ids.includes(id)))
    throw new Error('无法确认简历删除结果，请刷新后核对')
  if (data.length) resumeChanges.publish(owner, 'deleted')

  for (const id of data) notifyResumeReadChanged(id)

  return data
}
