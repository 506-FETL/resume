import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { toast } from 'sonner'
import library from '@/modules/resume/library/store'
import current from '@/modules/resume/store/current'
import { useJobContextStore } from '@/modules/tracker/store/job-context'

export async function prepareLibraryDeletion(targets: string[]) {
  const ids = targets.filter((id) => !isOfflineResumeId(id))

  if (!ids.length) return { targets, consequence: '' }

  const { readResumeDeletionImpact } =
    await import('@/modules/resume/adapters/supabase/deletion')

  const impact = await readResumeDeletionImpact(ids)

  if (targets.length === ids.length && !impact.size)
    throw new Error('简历已不存在或暂不可删除，请刷新后核对。')

  const total = { versions: 0, shares: 0, comments: 0, jobs: 0 }

  for (const item of impact.values()) {
    total.versions += item.versions
    total.shares += item.shares
    total.comments += item.comments
    total.jobs += item.jobs
  }

  const lost = [
    total.versions && `${total.versions} 个历史版本`,
    total.shares && `${total.shares} 个分享链接`,
    total.comments && `${total.comments} 条评论`,
  ].filter(Boolean)

  const consequence = [
    lost.length && `${lost.join('、')}也会一并删除。`,
    total.jobs && `${total.jobs} 个岗位将解除简历关联。`,
    ids.length > impact.size &&
      `${ids.length - impact.size} 份云端简历不可用，将跳过。`,
  ]
    .filter(Boolean)
    .join('')

  return {
    targets: targets.filter((id) => isOfflineResumeId(id) || impact.has(id)),
    consequence,
  }
}

export async function deleteLibraryResumes(
  targets: string[],
  showProgress = false,
) {
  const notice = showProgress ? toast.loading('正在删除简历…') : undefined

  try {
    const removed = await library.getState().deleteResumes(targets)
    const active = current.getState()

    if (active.resumeId && removed.includes(active.resumeId))
      active.clearCurrentResume()

    const { context: job, setContext } = useJobContextStore.getState()

    if (job?.resumeId && removed.includes(job.resumeId))
      setContext({ ...job, resumeId: null, resumeName: null, resumeType: null })

    return removed
  } finally {
    if (notice !== undefined) toast.dismiss(notice)
  }
}
