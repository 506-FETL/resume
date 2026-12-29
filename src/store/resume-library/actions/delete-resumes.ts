import { deleteConfirmedResumes } from '@/modules/library/application/commands'
import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { OfflineResumeRecord } from '@/modules/resume/contracts/offline-record'
import type { LibraryGet, LibrarySet } from '../library/types'
import { toast } from 'sonner'

// 切号会重置页面的删除标记，已经发出的请求仍需等到返回。离线稿由本机账户共用。
const deleting = new Set<string>()

function deletionKey(id: string, owner: string) {
  return isOfflineResumeId(id) ? id : JSON.stringify([owner, id])
}

export function isDeletingResume(id: string, owner: string) {
  return deleting.has(deletionKey(id, owner))
}

export function reserveDeletions(
  set: LibrarySet,
  get: LibraryGet,
  ids: string[],
) {
  const { libraryGeneration, libraryAccountId, syncingIds, _localDeletingIds } =
    get()

  const owner = libraryAccountId ?? ''

  const reserved = new Set(
    ids.filter(
      (id) =>
        !syncingIds.has(id) &&
        !_localDeletingIds.has(id) &&
        !isDeletingResume(id, owner),
    ),
  )

  for (const id of reserved) deleting.add(deletionKey(id, owner))

  if (reserved.size)
    set({ _localDeletingIds: new Set([..._localDeletingIds, ...reserved]) })

  function release() {
    for (const id of reserved) deleting.delete(deletionKey(id, owner))

    if (!reserved.size || libraryGeneration !== get().libraryGeneration) return

    const pending = new Set(get()._localDeletingIds)

    for (const id of reserved) pending.delete(id)
    set({ _localDeletingIds: pending })
  }

  return { reserved, release }
}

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
        await import('@/modules/resume/adapters/supabase/deletion')

      if (!active()) return []

      // 分包加载期间同步可能已经拿到了云端目标。未被阻止的项仍逐份返回结果。
      const { reserved, release } = reserveDeletions(
        set,
        get,
        items.map((item) => item.id),
      )

      const available = items.filter(({ id }) => reserved.has(id))

      const skipped = items
        .filter(({ id }) => !reserved.has(id))
        .map(({ id }) => ({ id, status: 'busy' as const }))

      if (!available.length) return skipped

      try {
        const removed = await deleteOwnedResumes(owner, available, active)

        return [...removed, ...skipped]
      } catch {
        return [
          ...available.map(({ id }) => ({ id, status: 'unknown' as const })),
          ...skipped,
        ]
      } finally {
        release()
      }
    },
    removeLocal: async (targets, available) => {
      const { deleteOfflineResumes } =
        await import('@/modules/resume/adapters/indexeddb/mutations')

      if (!current()) return []

      const { syncingIds } = get()

      const { reserved, release } = reserveDeletions(
        set,
        get,
        targets.map((item) => item.id),
      )

      const blocked = (id: string) => ({
        id,
        status: syncingIds.has(id)
          ? ('unavailable' as const)
          : ('busy' as const),
      })

      if (!reserved.size) return targets.map(({ id }) => blocked(id))

      try {
        // 保留同批次所有父子稿，事务内仍按实际关联、修订和同步状态检查。
        const result = await deleteOfflineResumes({
          source: 'library',
          targets,
          available: (id) => reserved.has(id) && available(id),
        })

        return result.map((item) =>
          reserved.has(item.id) ? item : blocked(item.id),
        )
      } finally {
        release()
      }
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
    return {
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
