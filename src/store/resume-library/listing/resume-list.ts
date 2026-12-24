import { resolveTemplateBinding } from '@/composition/template/lazy-defaults'
import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { StoreApi } from 'zustand'
import type { ResumeItem } from '../items/item'
import type { ResumeListState } from '../types'
import { deleteResumes } from '../actions/delete-resumes'
import { getAllOfflineResumes } from '@/composition/library/local-documents'
import { readResumeListTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import { getCurrentUser } from '@/modules/identity/public/session'
import { getErrorMessage } from '@/utils/error'

export interface ResumeListSlice {
  resumes: ResumeItem[]
  loading: boolean
  loadError: string | null
  accountId: string | null
  cancelLoad: () => void
  _localDeletingIds: Set<string>
  loadResumes: () => Promise<void>
  deleteResumes: (
    targets: ResumeDeletionTarget[],
  ) => ReturnType<typeof deleteResumes>
  updateResume: (
    resumeId: string,
    updates: { display_name: string; description: string; updated_at?: string },
  ) => void
  addResume: (resume: ResumeItem) => void
}

type SetState = StoreApi<ResumeListState>['setState']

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
              ? await import('@/modules/resume/public/sync-list').then(
                  ({ getAllResumesFromUser }) =>
                    getAllResumesFromUser(resolveTemplateBinding),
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

    deleteResumes: (targets) => deleteResumes(set, get, targets),

    updateResume: (resumeId, updates) => {
      set((state) => ({
        resumes: state.resumes.map((r) =>
          r.resume_id === resumeId ? { ...r, ...updates } : r,
        ),
        offlineResumes: isOfflineResumeId(resumeId)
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
