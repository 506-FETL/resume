import type { StoreApi } from 'zustand'
import { subscribeToResumeConfigUpdates } from '@/modules/resume/adapters/supabase/library-events'
import { resumeVersion } from '../listing/queries'
import type { ResumeListState } from '../types'

export function subscribeToLibrary(
  get: StoreApi<ResumeListState>['getState'],
  subscribe: StoreApi<ResumeListState>['subscribe'],
) {
  let cancelled = false
  let unSubscribe: (() => void) | undefined
  const generation = get().libraryGeneration
  const active = () => !cancelled && generation === get().libraryGeneration

  const inserts = new Map<string, string | undefined>()

  function hasVersion(id: string, version?: string) {
    const { libraryItems, libraryError } = get()

    return Boolean(
      version &&
      !libraryError &&
      libraryItems.some(
        (item) =>
          item.resume_id === id && resumeVersion(item.updated_at) === version,
      ),
    )
  }

  // 上传回执先于或晚于 INSERT 都可能发生。仅以同代次、同 ID 的实际读回版本去重。
  const stopTracking = subscribe((state, previous) => {
    if (!active() || !inserts.size || state.isSyncing || !previous.isSyncing)
      return

    const missing = [...inserts].some(
      ([id, version]) => !hasVersion(id, version),
    )

    inserts.clear()

    if (missing && state.libraryActive) state.refreshLibrary()
  })

  // 用户过滤下可能收不到 DELETE，初次就绪、重连及恢复可见时重新核对活跃页。
  function reconcile() {
    if (
      active() &&
      get().libraryActive &&
      document.visibilityState === 'visible'
    )
      get().refreshLibrary()
  }

  document.addEventListener('visibilitychange', reconcile)

  subscribeToResumeConfigUpdates(
    (payload) => {
      if (!active() || !get().libraryActive) return

      // 回声可能早于回执，云端删除锁由发起删除的任务释放。
      const deletedId =
        payload.eventType === 'DELETE' ? payload.old.resume_id : null

      if (deletedId && get()._localDeletingIds.has(deletedId)) return

      if (payload.eventType === 'INSERT') {
        const { resume_id, updated_at } = payload.new
        const version = resumeVersion(updated_at)

        if (get().syncingIds.has(resume_id)) {
          inserts.set(resume_id, version)

          return
        }
        if (hasVersion(resume_id, version)) return
      }

      if (payload.eventType === 'UPDATE') {
        get().invalidateLibraryUpdate(
          payload.new.resume_id,
          payload.new.updated_at,
        )
      } else get().refreshLibrary()
    },
    (status) => {
      if (status === 'SUBSCRIBED') reconcile()
    },
    get().libraryAccountId,
  )
    .then((unsub) => {
      if (!active()) unsub?.()
      else unSubscribe = unsub
    })
    .catch(() => {
      if (active()) console.error('简历更新订阅失败')
    })

  return () => {
    if (cancelled) return

    cancelled = true
    document.removeEventListener('visibilitychange', reconcile)
    stopTracking()
    unSubscribe?.()
  }
}
