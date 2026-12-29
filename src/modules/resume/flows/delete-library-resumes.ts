import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import type { DraftRemoval } from '@/modules/resume/contracts/variant-draft'
import { reserveDeletions } from '@/modules/resume/library/store/actions/delete-resumes'
import { toast } from 'sonner'
import library from '@/modules/resume/library/store'
import current from '@/modules/resume/store/current'
import { useJobContextStore } from '@/modules/tracker/store/job-context'

export async function prepareLibraryDeletion(targets: ResumeDeletionTarget[]) {
  const { libraryGeneration, libraryAccountId } = library.getState()

  const ids = targets
    .filter(({ id }) => !isOfflineResumeId(id))
    .map(({ id }) => id)

  if (!ids.length) return { targets, consequence: '' }
  if (!libraryAccountId) throw new Error('请先登录并重新选择简历。')

  const { readResumeDeletionImpact } =
    await import('@/modules/resume/adapters/supabase/deletion')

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
  const { libraryGeneration, libraryAccountId, deleteResumes } =
    library.getState()

  const { context: job } = useJobContextStore.getState()

  const sameVisit = () =>
    library.getState().libraryGeneration === libraryGeneration &&
    useJobContextStore.getState().context === job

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

    // 外键可能已解除关联，也可能已由其他人重新选稿。只读回这次确认删除的原绑定。
    if (
      job?.resumeId &&
      job.userId === libraryAccountId &&
      result.removed.includes(job.resumeId) &&
      sameVisit()
    ) {
      try {
        const { readJobContext } =
          await import('@/modules/tracker/flows/job-context')

        if (!sameVisit()) return result

        const fresh = await readJobContext(job.id)

        if (fresh.id !== job.id || fresh.userId !== job.userId)
          throw new Error('岗位不匹配')
        if (sameVisit()) {
          useJobContextStore.getState().setContext(fresh)

          if (fresh.resumeId)
            toast.info('岗位已关联其他简历，请核对后重新选择。')
        }
      } catch {
        if (sameVisit())
          toast.error('简历已删除，岗位关联未能刷新，请重新打开岗位核对。')
      }
    }

    return result
  } finally {
    if (notice !== undefined) toast.dismiss(notice)
  }
}

export async function discardLibraryDraft(target: DraftRemoval) {
  const { libraryGeneration, libraryAccountId } = library.getState()

  function assertCurrent() {
    if (
      libraryGeneration !== library.getState().libraryGeneration ||
      (target.ownerId && target.ownerId !== libraryAccountId)
    )
      throw new Error('登录状态已改变，请重新选择草稿。')
  }

  assertCurrent()

  const { reserved, release } = reserveDeletions(
    library.setState,
    library.getState,
    [target.draftId],
  )

  if (!reserved.size) throw new Error('岗位副本正在更新，请稍后重试。')

  try {
    if (isOfflineResumeId(target.draftId)) {
      const { deleteOfflineDraftVariant } =
        await import('@/modules/resume/adapters/indexeddb/variants')

      assertCurrent()
      await deleteOfflineDraftVariant(target)
    } else {
      const { deleteDraftVariant } =
        await import('@/modules/resume/adapters/supabase/cloud-drafts')

      assertCurrent()
      await deleteDraftVariant(target)
    }
  } finally {
    release()
  }

  // 删除回声可能在释放锁前到达。两处丢弃入口都按真实成功结果刷新一次。
  if (library.getState().libraryGeneration === libraryGeneration)
    await library
      .getState()
      .invalidateLibrary()
      .catch(() => {
        if (library.getState().libraryGeneration === libraryGeneration)
          toast.error('草稿已丢弃，简历列表刷新失败，请重新加载。')
      })
}
