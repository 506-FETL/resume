import { resolveTemplateBinding } from '@/modules/template/application/lazy-defaults'
import type { StoreApi } from 'zustand'
import type { ResumeItem } from '../items/item'
import type { ResumeListState } from '../types'
import { getAllOfflineResumes } from '@/modules/library/adapters/local-documents'
import { readResumeListTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import { getErrorMessage } from '@/utils/error'
import { toast } from 'sonner'
import { resumeVersion } from './queries'
import { subscribeToResumeConfigUpdates } from '@/modules/resume/adapters/supabase/library-events'

export interface ResumeListSlice {
  resumes: ResumeItem[]
  loading: boolean
  loadError: string | null
  accountId: string | null
  isOnline: boolean
  offlineResumes: ResumeItem[]
  setupRealtimeSubscription: () => () => void
  loadUnpagedResumes: () => Promise<void>
  refreshUnpagedCloudResumes: (current: () => boolean) => Promise<void>
}

export function createResumeListSlice(
  set: StoreApi<ResumeListState>['setState'],
  get: StoreApi<ResumeListState>['getState'],
  subscribe: StoreApi<ResumeListState>['subscribe'],
): ResumeListSlice {
  let cloudRevision = 0
  let requestId = 0

  async function readUnpagedSide(
    source: 'cloud' | 'local',
    current: () => boolean,
    read: () => Promise<ResumeItem[]>,
  ) {
    const local = source === 'local'
    const sameSide = (item: ResumeItem) => Boolean(item.isOffline) === local

    // 同侧的增删改会使快照过时。合并等待期间的变更补读一次，另一侧照常提交。
    for (let attempt = 0; current(); attempt++) {
      const revision = cloudRevision
      const before = get()
      const rows = await read()

      if (!current()) return

      const after = get()
      const original = before.resumes.filter(sameSide)
      const latest = after.resumes.filter(sameSide)

      if (
        (local
          ? before.removedLocalIds !== after.removedLocalIds
          : revision !== cloudRevision) ||
        original.length !== latest.length ||
        original.some((item, i) => item !== latest[i])
      ) {
        if (attempt) throw new Error('简历列表仍在变化，请刷新后核对')

        continue
      }

      // 未分页列表的初载、手动同步和外部删除都只替换一侧。另一侧可能已先写回。
      const other = after.resumes.filter((item) => !sameSide(item))
      const cloudRows = local ? other : rows
      const localRows = local ? rows : other

      set({
        resumes: [...cloudRows, ...localRows],
        ...(local && { offlineResumes: rows }),
      })

      return
    }
  }

  return {
    resumes: [],
    loading: true,
    loadError: null,
    accountId: null,
    isOnline: false,
    offlineResumes: [],
    refreshUnpagedCloudResumes: async (current) => {
      const { getAllResumesFromUser } =
        await import('@/modules/resume/adapters/supabase/catalog/sync')

      await readUnpagedSide('cloud', current, async () => {
        const rows = await getAllResumesFromUser(resolveTemplateBinding)

        return rows.map((item) => ({ ...item, isOffline: false }))
      })
    },

    loadUnpagedResumes: async () => {
      const request = ++requestId
      const { libraryGeneration } = get()

      const current = () =>
        request === requestId && get().libraryGeneration === libraryGeneration

      set({ loadError: null })

      try {
        const user = await getCurrentUser()

        if (!current()) return

        const nextAccountId = user?.id ?? null

        if (get().accountId !== nextAccountId) {
          set({
            resumes: [],
            offlineResumes: [],
            loading: true,
            accountId: nextAccountId,
          })
        }

        set({ isOnline: Boolean(user) })

        const outcomes = await Promise.allSettled([
          user && get().refreshUnpagedCloudResumes(current),
          readUnpagedSide('local', current, async () => {
            const localResumes = await getAllOfflineResumes()

            return localResumes.map((r) => ({
              ...r,
              isOffline: true,
              templateBinding: readResumeListTemplateBinding(
                r.data.templateBinding,
              ),
            }))
          }),
        ])

        if (!current()) return

        const failed = outcomes.find((outcome) => outcome.status === 'rejected')

        if (failed?.status === 'rejected')
          set({ loadError: getErrorMessage(failed.reason) })
      } catch (error) {
        if (current()) set({ loadError: getErrorMessage(error) })
      } finally {
        if (current()) set({ loading: false })
      }
    },

    setupRealtimeSubscription: () => {
      let cancelled = false
      let unSubscribe: (() => void) | undefined
      const generation = get().libraryGeneration
      const active = () => !cancelled && generation === get().libraryGeneration
      let pending: { id: string | number } | undefined

      const inserts = new Map<string, string | undefined>()

      function hasVersion(id: string, version?: string) {
        const { libraryItems, libraryError } = get()

        return Boolean(
          version &&
          !libraryError &&
          libraryItems.some(
            (item) =>
              item.resume_id === id &&
              resumeVersion(item.updated_at) === version,
          ),
        )
      }

      // 上传回执先于或晚于 INSERT 都可能发生。仅以同代次、同 ID 的实际读回版本去重。
      const stopTracking = subscribe((state, previous) => {
        if (
          !active() ||
          !inserts.size ||
          state.isSyncing ||
          !previous.isSyncing
        )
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

      function dismiss() {
        if (pending) toast.dismiss(pending.id)

        pending = undefined
      }

      async function reloadAfterDelete() {
        dismiss()

        const notice = { id: toast.loading('检测到简历变动，正在同步...') }
        const current = () => active() && pending === notice

        pending = notice

        try {
          await get().refreshUnpagedCloudResumes(current)

          if (current()) toast.success('简历已同步删除')
        } catch {
          if (current()) toast.error('同步失败，请重试')
        } finally {
          if (pending === notice) dismiss()
        }
      }

      subscribeToResumeConfigUpdates(
        (payload) => {
          if (!active()) return

          // 回声可能早于回执，云端删除锁由发起删除的任务释放。
          const deletedId =
            payload.eventType === 'DELETE' ? payload.old.resume_id : null

          if (deletedId && get()._localDeletingIds.has(deletedId)) return

          if (get().libraryActive) {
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

            return
          }

          // 首次全读尚未返回时，被改名或删除的行可能还不在列表里。
          switch (payload.eventType) {
            case 'INSERT': {
              const resume: ResumeItem = {
                resume_id: payload.new.resume_id,
                created_at: payload.new.created_at,
                updated_at: payload.new.updated_at,
                type: payload.new.type,
                display_name: payload.new.display_name,
                description: payload.new.description,
                isOffline: false,
                templateBinding: readResumeListTemplateBinding(
                  payload.new.template_binding,
                ),
              }

              const { resumes } = get()

              if (resumes.some((r) => r.resume_id === resume.resume_id)) break

              cloudRevision++
              set({ resumes: [resume, ...resumes] })
              break
            }

            case 'UPDATE': {
              cloudRevision++

              set((state) => ({
                resumes: state.resumes.map((r) =>
                  r.resume_id === payload.new.resume_id
                    ? {
                        ...r,
                        display_name: payload.new.display_name,
                        description: payload.new.description,
                        updated_at: payload.new.updated_at,
                        templateBinding: readResumeListTemplateBinding(
                          payload.new.template_binding,
                        ),
                      }
                    : r,
                ),
              }))

              break
            }

            case 'DELETE':
              if (!deletedId) break

              cloudRevision++

              if (get().resumes.some((item) => item.resume_id === deletedId))
                reloadAfterDelete()

              break
          }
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
        dismiss()
        unSubscribe?.()
      }
    },
  }
}
