import { deleteConfirmedResumes } from '@/modules/resume/library/application/commands'
import type {
  ResumeDeletionTarget,
  ResumeDeletionReceipt,
} from '@/modules/resume/contracts/deletion'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { StoreApi } from 'zustand'
import type { ResumeListState } from '../types'
import { removeLibraryRows } from '../library/queries'
import { toast } from 'sonner'

export async function deleteResumes(
  set: StoreApi<ResumeListState>['setState'],
  get: StoreApi<ResumeListState>['getState'],
  targets: ResumeDeletionTarget[],
) {
  const { libraryAccountId } = get()
  const current = () => get().libraryAccountId === libraryAccountId
  const cloud = targets.filter(({ id }) => !isOfflineResumeId(id))

  const { syncingIds, _localDeletingIds } = get()

  const busy = targets.filter(
    ({ id }) => syncingIds.has(id) || _localDeletingIds.has(id),
  )

  const available = targets.filter((t) => !busy.includes(t))

  const receipts = busy.map(({ id }) => ({
    id,
    status: 'busy' as const,
  })) as ResumeDeletionReceipt[]

  set({
    _localDeletingIds: new Set([
      ..._localDeletingIds,
      ...available.map((t) => t.id),
    ]),
  })

  try {
    receipts.push(
      ...(await deleteConfirmedResumes(available, {
        ownerId: libraryAccountId,
        current,
        syncing: (id) => get().syncingIds.has(id),
        removeCloud: async (owner, items, active) => {
          const { deleteOwnedResumes } =
            await import('@/modules/resume/adapters/supabase/deletion')

          return deleteOwnedResumes(owner, items, active)
        },
        removeLocal: async (targets, available) => {
          const { deleteOfflineResumes } =
            await import('@/modules/resume/adapters/indexeddb/mutations')

          return deleteOfflineResumes(targets, { available })
        },
      })),
    )
  } finally {
    const pending = new Set(get()._localDeletingIds)

    for (const { id } of available) pending.delete(id)
    set({ _localDeletingIds: pending })
  }

  const result = {
    removed: [] as string[],
    changed: [] as string[],
    unavailable: [] as string[],
    unknown: [] as string[],
    busy: [] as string[],
  }

  const backups: NonNullable<ResumeDeletionReceipt['backup']>[] = []

  for (const receipt of receipts) {
    result[receipt.status].push(receipt.id)

    if (receipt.status === 'removed' && receipt.backup)
      backups.push(receipt.backup)
  }

  if (!current()) return result

  if (result.removed.length) removeLibraryRows(new Set(result.removed))

  await get()
    .invalidateLibrary()
    .catch(() => {
      if (current()) toast.error('简历列表刷新失败，请重新加载')
    })

  if (!current()) return result

  async function undo() {
    const { undoOfflineDeletion } =
      await import('@/modules/resume/adapters/indexeddb/mutations')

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
  if (result.removed.length > backups.length)
    toast.success(`已删除 ${result.removed.length - backups.length} 份云端简历`)

  const failures = [
    result.changed.length &&
      `${result.changed.length} 份简历已更新，请核对后重新选择`,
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
