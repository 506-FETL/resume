import type { StoreApi } from 'zustand'
import type { ResumeItem } from './item'
import type { ResumeListState } from './types'
import { toast } from 'sonner'
import { isOfflineResumeId } from '@/lib/resume-id'
import { getAllOfflineResumes } from '@/lib/offline-resume-manager/queries'
import { readResumeListTemplateBinding } from '@/lib/resume-template/list-binding'
import { getCurrentUser } from '@/lib/supabase/user'
import useCurrentResumeStore from '@/store/resume/current'
import { getErrorMessage } from '@/utils'

export interface ResumeListSlice {
  resumes: ResumeItem[]
  loading: boolean
  loadError: string | null
  accountId: string | null
  cancelLoad: () => void
  _localDeletingIds: Set<string>
  loadResumes: () => Promise<void>
  deleteResume: (id: string) => void
  updateResume: (
    resumeId: string,
    updates: { display_name: string; description: string; updated_at?: string },
  ) => void
  addResume: (resume: ResumeItem) => void
}

type SetState = StoreApi<ResumeListState>['setState']

function clearDeletedCurrentResume(resumeId: string) {
  const currentResume = useCurrentResumeStore.getState()

  if (currentResume.resumeId === resumeId) currentResume.clearCurrentResume()
}

export function createResumeListSlice(
  set: SetState,
  get: StoreApi<ResumeListState>['getState'],
): ResumeListSlice {
  let requestId = 0
  let accountId: string | null | undefined

  return {
    resumes: [],
    loading: true,
    loadError: null,
    accountId: null,
    cancelLoad: () => {
      requestId += 1
    },
    _localDeletingIds: new Set<string>(),

    loadResumes: async () => {
      const request = ++requestId

      set({ loadError: null })

      try {
        const user = await getCurrentUser()

        if (request !== requestId) return

        const nextAccountId = user?.id ?? null

        if (accountId !== nextAccountId) {
          accountId = nextAccountId

          set({
            resumes: [],
            offlineResumes: [],
            loading: true,
            accountId: nextAccountId,
          })
        }

        set({ isOnline: Boolean(user) })

        const outcomes = await Promise.allSettled([
          (async () => {
            const onlineResumes = user
              ? await import('@/lib/supabase/resume/form').then(
                  ({ getAllResumesFromUser }) => getAllResumesFromUser(),
                )
              : []

            if (request === requestId)
              set((state) => ({
                resumes: [
                  ...onlineResumes.map((r) => ({ ...r, isOffline: false })),
                  ...state.resumes.filter((r) => r.isOffline),
                ],
              }))
          })(),
          (async () => {
            const localResumes = await getAllOfflineResumes()

            const offlineResumes = localResumes.map((r) => ({
              ...r,
              isOffline: true,
              templateBinding: readResumeListTemplateBinding(
                r.data.templateBinding,
              ),
            }))

            if (request === requestId)
              set((state) => ({
                resumes: [
                  ...state.resumes.filter((r) => !r.isOffline),
                  ...offlineResumes,
                ],
                offlineResumes,
              }))
          })(),
        ])

        if (request !== requestId) return

        const failed = outcomes.find((outcome) => outcome.status === 'rejected')

        if (failed?.status === 'rejected')
          set({ loadError: getErrorMessage(failed.reason) })
      } catch (error) {
        if (request === requestId) set({ loadError: getErrorMessage(error) })
      } finally {
        if (request === requestId) set({ loading: false })
      }
    },

    deleteResume: (id: string) => {
      const isOffline = isOfflineResumeId(id)
      const generation = get().libraryGeneration

      if (!isOffline) {
        set((state) => {
          const newSet = new Set(state._localDeletingIds)

          newSet.add(id)

          return { _localDeletingIds: newSet }
        })
      }

      const deletePromise = (async () => {
        const offline = isOffline
          ? await import('@/lib/offline-resume-manager/mutations')
          : null

        const online = !isOffline
          ? await import('@/lib/supabase/resume/form')
          : null

        if (generation !== get().libraryGeneration)
          throw new Error('登录状态已改变')

        const removed = await offline?.deleteOfflineResume(id)

        if (online) await online.deleteResume(id)

        if (generation !== get().libraryGeneration) return

        set((state) => ({
          resumes: state.resumes.filter((r) => r.resume_id !== id),
          offlineResumes: isOffline
            ? state.offlineResumes.filter((r) => r.resume_id !== id)
            : state.offlineResumes,
        }))

        clearDeletedCurrentResume(id)
        await get().invalidateLibrary()

        if (offline && removed && generation === get().libraryGeneration)
          return async () => {
            if (generation !== get().libraryGeneration)
              throw new Error('登录状态已改变')

            await offline.undoOfflineDeletion(removed)
            await get().invalidateLibrary()
          }
      })()

      toast.promise(deletePromise, {
        loading: '正在删除简历...',
        success: (undo) =>
          undo
            ? {
                message: '本地简历已删除',
                duration: 10000,
                action: {
                  label: '撤销删除',
                  onClick: () => {
                    toast.promise(undo(), {
                      loading: '正在恢复',
                      success: '已恢复本地简历',
                      error: '恢复失败，请在原账户重试',
                    })
                  },
                },
              }
            : { message: '简历已删除' },
        error: () => {
          if (!isOffline && generation === get().libraryGeneration) {
            set((state) => {
              const newSet = new Set(state._localDeletingIds)

              newSet.delete(id)

              return { _localDeletingIds: newSet }
            })
          }

          return '删除失败，请重试'
        },
      })
    },

    updateResume: (resumeId, updates) => {
      set((state) => ({
        resumes: state.resumes.map((r) =>
          r.resume_id === resumeId ? { ...r, ...updates } : r,
        ),
        offlineResumes: resumeId.startsWith('local-')
          ? state.offlineResumes.map((r) =>
              r.resume_id === resumeId ? { ...r, ...updates } : r,
            )
          : state.offlineResumes,
      }))

      get().invalidateLibraryUpdate(resumeId, updates.updated_at)
    },

    addResume: (resume) => {
      set((state) => ({
        resumes: state.resumes.some(
          (item) => item.resume_id === resume.resume_id,
        )
          ? state.resumes
          : [resume, ...state.resumes],
        offlineResumes:
          resume.isOffline &&
          !state.offlineResumes.some(
            (item) => item.resume_id === resume.resume_id,
          )
            ? [resume, ...state.offlineResumes]
            : state.offlineResumes,
      }))

      get().invalidateLibrary()
    },
  }
}
