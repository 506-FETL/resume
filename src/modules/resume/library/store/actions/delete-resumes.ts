import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { StoreApi } from 'zustand'
import type { ResumeListState } from '../types'
import { removeLibraryRows } from '../library/queries'
import { toast } from 'sonner'

export async function deleteResumes(
  set: StoreApi<ResumeListState>['setState'],
  get: StoreApi<ResumeListState>['getState'],
  ids: string[],
) {
  const { syncingIds, _localDeletingIds } = get()

  const available = [...new Set(ids)].filter(
    (id) => !syncingIds.has(id) && !_localDeletingIds.has(id),
  )

  const local = available.filter(isOfflineResumeId)
  const cloud = available.filter((id) => !isOfflineResumeId(id))

  if (available.length < ids.length)
    toast.error('正在更新的简历未删除，请稍后重试')
  if (!available.length) return []

  set({ _localDeletingIds: new Set([..._localDeletingIds, ...available]) })

  const [backups, deleted] = await Promise.all([
    local.length
      ? import('@/modules/resume/adapters/indexeddb/mutations')
          .then((db) => db.deleteOfflineResumes(local))
          .catch(() => {
            toast.error('本地简历删除失败，请重试')

            return []
          })
      : [],
    cloud.length
      ? import('@/modules/resume/adapters/supabase/deletion')
          .then((db) => db.deleteOwnedResumes(cloud))
          .catch(() => {
            toast.error('云端简历删除结果未知，请刷新核对')

            return null
          })
      : [],
  ])

  const pending = new Set(get()._localDeletingIds)

  for (const id of available) pending.delete(id)
  set({ _localDeletingIds: pending })

  const removed = [...backups.map((row) => row.resume_id), ...(deleted ?? [])]

  if (removed.length) removeLibraryRows(new Set(removed))

  await get()
    .invalidateLibrary()
    .catch(() => toast.error('简历列表刷新失败，请重新加载'))

  async function undo() {
    const { undoOfflineDeletion } =
      await import('@/modules/resume/adapters/indexeddb/mutations')

    const results = await Promise.allSettled(backups.map(undoOfflineDeletion))

    await get().invalidateLibrary()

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
  if (deleted?.length) toast.success('已删除 ' + deleted.length + ' 份云端简历')
  if (deleted && deleted.length < cloud.length)
    toast.error('部分云端简历已不存在或暂不可删除')

  return removed
}
