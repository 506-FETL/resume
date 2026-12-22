import { isOfflineResumeId } from '@/modules/resume/domain/identity'
import type { OfflineResumeRecord } from '@/modules/resume/adapters/indexeddb/storage/database'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/modules/library/adapters/supabase/library'
import useCurrentResumeStore from '@/store/resume/current'
import type { LibraryGet, LibrarySet } from '../library/types'
import { toast } from 'sonner'

export async function deleteResumes(
  set: LibrarySet,
  get: LibraryGet,
  ids: string[],
) {
  const { libraryGeneration, libraryAccountId, syncingIds } = get()
  const current = () => get().libraryGeneration === libraryGeneration
  const removed = new Set<string>()
  const backups: OfflineResumeRecord[] = []
  const cloud = ids.filter((id) => !isOfflineResumeId(id))
  const local = ids.filter((id) => isOfflineResumeId(id) && !syncingIds.has(id))

  async function deleteCloud() {
    if (!cloud.length || !libraryAccountId) return

    const { deleteOwnedResumes } =
      await import('@/modules/resume/adapters/supabase/form')

    if (!current()) return

    set((state) => ({
      _localDeletingIds: new Set([...state._localDeletingIds, ...cloud]),
    }))

    for (
      let index = 0;
      index < cloud.length && current();
      index += RESUME_LIBRARY_PAGE_SIZE
    ) {
      const batch = cloud.slice(index, index + RESUME_LIBRARY_PAGE_SIZE)
      const deleted = await deleteOwnedResumes(libraryAccountId, batch)

      deleted.forEach((id) => removed.add(id))
    }
  }

  async function deleteLocal() {
    if (!local.length) return

    const { deleteOfflineResume } =
      await import('@/modules/resume/adapters/indexeddb/mutations')

    for (const id of local) {
      if (!current()) return

      const record = await deleteOfflineResume(id, () => {
        if (!current() || get().syncingIds.has(id))
          throw new Error('简历正在同步或登录状态已改变')
      })

      if (record) {
        backups.push(record)
        removed.add(id)
      }
    }
  }

  await Promise.allSettled([deleteCloud(), deleteLocal()])

  if (!current()) return []

  const failed = ids.filter((id) => !removed.has(id))

  set((state) => {
    const pending = new Set(state._localDeletingIds)

    failed.forEach((id) => pending.delete(id))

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

  const active = useCurrentResumeStore.getState()

  if (active.resumeId && removed.has(active.resumeId))
    active.clearCurrentResume()

  await get().invalidateLibrary()

  if (!current()) return []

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
  if (failed.length)
    toast.error(`${failed.length} 份简历未确认删除，请核对后重试`)

  return failed
}
