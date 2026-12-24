import { getOfflineResumeById } from '@/composition/library/local-documents'
import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'
import type { StoreApi } from 'zustand'
import type { ResumeItem } from '../items/item'
import type { ResumeListState } from '../types'
import { toast } from 'sonner'
import { readResumeListTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { subscribeToResumeConfigUpdates } from '@/composition/resume/catalog/library-events'

export interface ResumeSyncSlice {
  isOnline: boolean
  offlineResumes: ResumeItem[]
  isSyncing: boolean
  syncingIds: Set<string>
  syncResumes: (selectedIds: string[]) => Promise<void>
  setupRealtimeSubscription: () => () => void
}

type SetState = StoreApi<ResumeListState>['setState']

type GetState = StoreApi<ResumeListState>['getState']

export function createResumeSyncSlice(
  set: SetState,
  get: GetState,
): ResumeSyncSlice {
  return {
    isOnline: false,
    offlineResumes: [],
    isSyncing: false,
    syncingIds: new Set<string>(),

    syncResumes: async (selectedIds: string[]) => {
      if (selectedIds.length === 0) return

      const generation = get().libraryGeneration

      set({ isSyncing: true, syncingIds: new Set(selectedIds) })

      try {
        const [{ syncOfflineResumesToCloud }, { prepareTransferTarget }] =
          await Promise.all([
            import('@/composition/resume/offline/migration'),
            import('@/composition/optimization/transfer'),
          ])

        if (generation !== get().libraryGeneration) return

        const result = await syncOfflineResumesToCloud(
          getOfflineResumeById,
          prepareTransferTarget,
          selectedIds,
        )

        if (generation !== get().libraryGeneration) return

        if (result.success > 0) {
          const successIds = new Set(result.successIds)

          set((state) => {
            const remaining = state.offlineResumes.filter(
              (r) => !successIds.has(r.resume_id),
            )

            return {
              resumes: state.resumes.filter(
                (r) => !r.isOffline || !successIds.has(r.resume_id),
              ),
              offlineResumes: remaining,
              showSyncDialog:
                remaining.length === 0 ? false : state.showSyncDialog,
            }
          })

          toast.success(`已同步 ${result.success} 个简历到云端`)
        }

        if (result.deferred > 0)
          toast.warning(`${result.deferred} 份简历仍在生成，请完成后再同步`)
        if (result.cleanupPending > 0)
          toast.warning(
            `${result.cleanupPending} 份已上传，本地副本未清理，请核对后重试`,
          )
        if (result.conflicts > 0)
          toast.warning(
            `${result.conflicts} 份本地与云端内容不同，请核对两份简历`,
          )
        if (result.unconfirmed > 0)
          toast.warning(`${result.unconfirmed} 份上传结果待核实，请重试同步`)
        if (result.failed > 0) toast.error(`${result.failed} 份简历未能上传`)

        if (
          result.success > 0 ||
          result.cleanupPending > 0 ||
          result.conflicts > 0
        ) {
          try {
            if (get().libraryActive) {
              await get().refreshLibrary()

              return
            }

            const { getAllResumesFromUser } =
              await import('@/composition/resume/catalog/sync')

            const onlineResumes = await getAllResumesFromUser(
              resolveTemplateBinding,
            )

            if (generation !== get().libraryGeneration) return

            const newOnlineResumes = onlineResumes.map((r) => ({
              ...r,
              isOffline: false,
            }))

            set((state) => ({
              resumes: [
                ...newOnlineResumes,
                ...state.resumes.filter((r) => r.isOffline),
              ],
            }))
          } catch {
            if (generation === get().libraryGeneration)
              toast.error('云端列表刷新失败，请刷新页面查看已同步简历')
          }
        }
      } catch {
        if (generation === get().libraryGeneration)
          toast.error('同步失败，请稍后重试')
      } finally {
        if (generation === get().libraryGeneration)
          set({ isSyncing: false, syncingIds: new Set() })
      }
    },

    setupRealtimeSubscription: () => {
      let cancelled = false
      let unSubscribe: (() => void) | undefined
      const generation = get().libraryGeneration

      subscribeToResumeConfigUpdates((payload) => {
        if (cancelled || generation !== get().libraryGeneration) return

        if (get().libraryActive) {
          const deletedId =
            payload.eventType === 'DELETE' ? payload.old.resume_id : null

          if (deletedId && get()._localDeletingIds.has(deletedId)) {
            set((state) => {
              const ids = new Set(state._localDeletingIds)

              ids.delete(deletedId)

              return { _localDeletingIds: ids }
            })

            return
          }

          if (payload.eventType === 'UPDATE') {
            get().invalidateLibraryUpdate(
              payload.new.resume_id,
              payload.new.updated_at,
            )
          } else get().refreshLibrary()

          return
        }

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

            set((state) => {
              if (state.resumes.some((r) => r.resume_id === resume.resume_id))
                return state

              return { resumes: [resume, ...state.resumes] }
            })

            break
          }

          case 'UPDATE': {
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

          case 'DELETE': {
            const deletedResumeId = payload.old.resume_id

            if (!deletedResumeId) break

            const { _localDeletingIds, resumes } = get()

            const existsLocally = resumes.some(
              (resume) => resume.resume_id === deletedResumeId,
            )

            if (_localDeletingIds.has(deletedResumeId) || !existsLocally) {
              set((state) => {
                const newSet = new Set(state._localDeletingIds)

                newSet.delete(deletedResumeId)

                return { _localDeletingIds: newSet }
              })

              break
            }

            const syncPromise = async () => {
              const { getAllResumesFromUser } =
                await import('@/composition/resume/catalog/sync')

              const onlineResumes = await getAllResumesFromUser(
                resolveTemplateBinding,
              )

              if (cancelled || generation !== get().libraryGeneration) return

              const formattedOnlineResumes = onlineResumes.map((r) => ({
                ...r,
                isOffline: false,
              }))

              set((state) => {
                const offlineOnly = state.resumes.filter((r) => r.isOffline)

                return { resumes: [...formattedOnlineResumes, ...offlineOnly] }
              })
            }

            toast.promise(syncPromise, {
              loading: '检测到简历变动，正在同步...',
              success: '简历已同步删除',
              error: '同步失败，请重试',
            })

            break
          }
        }
      })
        .then((unsub) => {
          if (cancelled) unsub?.()
          else unSubscribe = unsub
        })
        .catch((error) => {
          console.error(error.message)
        })

      return () => {
        cancelled = true
        unSubscribe?.()
      }
    },
  }
}
