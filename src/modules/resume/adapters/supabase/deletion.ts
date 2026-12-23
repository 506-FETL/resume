import type {
  ResumeDeletionTarget,
  ResumeDeletionImpact,
  ResumeDeletionReceipt,
} from '../../contracts/deletion'
import type { DraftRemoval } from '../../contracts/variant-draft'
import { resumeChanges } from '../../application/changes'
import { notifyResumeReadChanged } from '../../application/read-events'
import { isCloudResumeId, ResumeNotFoundError } from '../../contracts/identity'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'

interface CloudDeletionTarget extends ResumeDeletionTarget {
  draft?: Pick<DraftRemoval, 'status' | 'parentResumeId'>
}

export async function readResumeDeletionImpact(ownerId: string, ids: string[]) {
  const { data, error } = await supabase.rpc('prepare_resume_deletion', {
    p_owner: ownerId,
    p_resume_ids: ids,
  })

  if (error || !data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('无法读取关联数据，请重试。')

  const impact = new Map<string, ResumeDeletionImpact>()

  for (const id of ids) {
    const item = data[id]

    if (!item) continue

    if (
      typeof item.revision !== 'string' ||
      !item.revision ||
      typeof item.dependent !== 'boolean' ||
      ![item.versions, item.shares, item.comments, item.jobs].every(
        (count) => Number.isSafeInteger(count) && count >= 0,
      )
    )
      throw new Error('无法核实关联数据，请重试。')

    impact.set(id, item)
  }

  return impact
}

export async function deleteOwnedResumes(
  ownerId: string,
  targets: CloudDeletionTarget[],
  current?: () => boolean,
): Promise<ResumeDeletionReceipt[]> {
  if (
    !targets.length ||
    targets.some(({ id, revision }) => !isCloudResumeId(id) || !revision)
  )
    throw new ResumeNotFoundError()

  const user = await readSessionOwner()

  if (user?.id !== ownerId || (current && !current()))
    throw new Error('登录状态已改变')

  const { data, error } = await supabase.rpc('delete_confirmed_resumes', {
    p_owner: ownerId,
    p_targets: targets,
  })

  if (error?.message === 'resume_deletion_conflict')
    return targets.map(({ id }) => ({ id, status: 'changed' }))

  if (error?.code === '55P03' || error?.code === '40P01')
    return targets.map(({ id }) => ({ id, status: 'busy' }))

  if (error) throw error
  if (!Array.isArray(data))
    throw new Error('无法确认简历删除结果，请刷新后核对')

  const pending = new Set(targets.map(({ id }) => id))
  const receipts: ResumeDeletionReceipt[] = []

  for (const item of data) {
    const { id, status } = item ?? {}

    if (
      !pending.delete(id) ||
      !['removed', 'changed', 'unavailable'].includes(status)
    )
      throw new Error('简历删除结果不一致，请刷新后核对')

    receipts.push({ id, status })
  }

  if (pending.size) throw new Error('简历删除结果不完整，请刷新后核对')

  const deleted = receipts.filter(({ status }) => status === 'removed')

  if (deleted.length) resumeChanges.publish(ownerId, 'deleted')

  for (const { id } of deleted) notifyResumeReadChanged(id)

  return receipts
}
