import { deleteConfirmedResumes } from '@/modules/library/application/commands'
import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { OfflineResumeRecord } from '@/modules/resume/contracts/offline-record'
import type { LibraryGet, LibrarySet } from '../library/types'
import { toast } from 'sonner'

export async function deleteResumes(
  set: LibrarySet,
  get: LibraryGet,
  targets: ResumeDeletionTarget[],
) {
  const { libraryGeneration, libraryAccountId } = get()
  const current = () => get().libraryGeneration === libraryGeneration
  const cloud = targets.filter(({ id }) => !isOfflineResumeId(id))

  const receipts = await deleteConfirmedResumes(targets, {
    ownerId: libraryAccountId,
    current,
    syncing: (id) => get().syncingIds.has(id),
    removeCloud: async (owner, items, active) => {
      const { deleteOwnedResumes } =
        await import('@/composition/resume/content/cloud-changes')

      if (!active()) return []

      set((state) => ({
        _localDeletingIds: new Set([
          ...state._localDeletingIds,
          ...items.map((item) => item.id),
        ]),
      }))

      return deleteOwnedResumes(owner, items, active)
    },
    removeLocal: async (targets, available) => {
      const { deleteOfflineResumes } =
        await import('@/composition/resume/offline/local-changes')

      return deleteOfflineResumes({ source: 'library', targets, available })
    },
  })

  const result = {
    removed: [] as string[],
    changed: [] as string[],
    unavailable: [] as string[],
    unknown: [] as string[],
    busy: [] as string[],
  }

  const backups: OfflineResumeRecord[] = []

  for (const receipt of receipts) {
    result[receipt.status].push(receipt.id)

    if (receipt.status === 'removed' && receipt.backup)
      backups.push(receipt.backup)
  }

  if (!current()) return result

  const removed = new Set(result.removed)

  set((state) => {
    const pending = new Set(state._localDeletingIds)

    for (const { id, status } of receipts)
      if (status !== 'removed') pending.delete(id)

    return {
      _localDeletingIds: pending,
      resumes: state.resumes.filter((item) => !removed.has(item.resume_id)),
      offlineResumes: state.offlineResumes.filter(
        (item) => !removed.has(item.resume_id),
      ),
      libraryItems: state.libraryItems.filter(
        (item) => !removed.has(item.resume_id),
      ),
    }
  })

  await get()
    .invalidateLibrary()
    .catch(() => {
      if (current()) toast.error('简历列表刷新失败，请重新加载')
    })

  if (!current()) return result

  async function undo() {
    const { undoOfflineDeletion } =
      await import('@/composition/resume/offline/local-changes')

    if (!current()) throw new Error('登录状态已改变')

    const results = await Promise.allSettled(backups.map(undoOfflineDeletion))

    if (current()) await get().invalidateLibrary()
    if (results.some((r) => r.status === 'rejected'))
      throw new Error('部分简历恢复失败')
  }

  if (backups.length) {
    toast.success(
      backups.length === 1
        ? '本地简历已删除'
        : `已删除 ${backups.length} 份本地简历`,
      {
        duration: 10000,
        action: {
          label: cloud.length ? '撤销本地删除' : '撤销删除',
          onClick: () => {
            toast.promise(undo(), {
              loading: '正在恢复',
              success: '已恢复本地简历',
              error: '未能恢复全部本地简历，请核对列表',
            })
          },
        },
      },
    )
  }
  if (removed.size > backups.length)
    toast.success(`已删除 ${removed.size - backups.length} 份云端简历`)

  const failures = [
    result.changed.length &&
      `${result.changed.length} 份简历或关联数据已更新，请核对后重新选择`,
    result.unavailable.length &&
      `${result.unavailable.length} 份简历已不存在或暂不可删除`,
    result.busy.length &&
      `${result.busy.length} 份简历正在更新，本次未删除，请稍后重试`,
    result.unknown.length &&
      `${result.unknown.length} 份简历删除结果未知，请刷新核对`,
  ].filter(Boolean)

  if (failures.length) toast.error(failures.join('。'))

  return result
}
