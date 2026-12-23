import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import { toast } from 'sonner'
import library from '@/store/resume-library'
import current from '@/store/resume/current'

export async function prepareLibraryDeletion(targets: ResumeDeletionTarget[]) {
  const { libraryGeneration, libraryAccountId } = library.getState()

  const ids = targets
    .filter(({ id }) => !isOfflineResumeId(id))
    .map(({ id }) => id)

  if (!ids.length) return { targets, consequence: '' }
  if (!libraryAccountId) throw new Error('请先登录并重新选择简历。')

  const { readResumeDeletionImpact } =
    await import('@/composition/resume/content/cloud-changes')

  const impact = await readResumeDeletionImpact(libraryAccountId, ids)

  if (libraryGeneration !== library.getState().libraryGeneration)
    throw new Error('登录状态已改变，请重新选择简历。')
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
    targets: targets.map((target) => ({
      ...target,
      impact: impact.get(target.id),
    })),
    consequence,
  }
}

export async function deleteLibraryResumes(
  targets: ResumeDeletionTarget[],
  showProgress = false,
) {
  const { libraryGeneration, deleteResumes } = library.getState()
  const notice = showProgress ? toast.loading('正在删除简历…') : undefined

  try {
    const result = await deleteResumes(targets)
    const active = current.getState()

    if (
      library.getState().libraryGeneration === libraryGeneration &&
      active.resumeId &&
      result.removed.includes(active.resumeId)
    )
      active.clearCurrentResume()

    return result
  } finally {
    if (notice !== undefined) toast.dismiss(notice)
  }
}
