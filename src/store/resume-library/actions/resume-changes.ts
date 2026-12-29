import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { StoreApi } from 'zustand'
import type { ResumeItem } from '../items/item'
import type { ResumeListState } from '../types'
import { deleteResumes } from './delete-resumes'

export interface ResumeListUpdate {
  display_name: string
  description: string
  updated_at?: string
}

export interface ResumeChangesSlice {
  isSyncing: boolean
  syncingIds: Set<string>
  _localDeletingIds: Set<string>
  removedLocalIds: ReadonlySet<string>
  removeSyncedResumes: (successIds: string[], missingIds?: string[]) => void
  deleteResumes: (
    targets: ResumeDeletionTarget[],
  ) => ReturnType<typeof deleteResumes>
  updateResume: (resumeId: string, updates: ResumeListUpdate) => void
  addResume: (resume: ResumeItem) => void
}

export function createResumeChangesSlice(
  set: StoreApi<ResumeListState>['setState'],
  get: StoreApi<ResumeListState>['getState'],
): ResumeChangesSlice {
  return {
    isSyncing: false,
    syncingIds: new Set<string>(),
    _localDeletingIds: new Set<string>(),
    removedLocalIds: new Set(),
    removeSyncedResumes: (successIds, missingIds = []) => {
      if (!successIds.length && !missingIds.length) return

      const removedLocalIds = new Set([...successIds, ...missingIds])

      const keep = (item: ResumeItem) =>
        !item.isOffline || !removedLocalIds.has(item.resume_id)

      set((state) => {
        const offlineResumes = state.offlineResumes.filter(keep)
        const libraryParents = { ...state.libraryParents }
        const libraryPreviousParents = { ...state.libraryPreviousParents }
        const libraryParentErrors = { ...state.libraryParentErrors }

        // 子稿可能仍在列表里。已确认移除的原稿不能再从刷新前的缓存打开。
        for (const id of removedLocalIds) {
          libraryParents[id] = null
          delete libraryPreviousParents[id]
          delete libraryParentErrors[id]
        }

        return {
          removedLocalIds,
          libraryParents,
          libraryPreviousParents,
          libraryParentErrors,
          libraryPendingItems: state.libraryPendingItems.filter(keep),
          resumes: state.resumes.filter(keep),
          libraryItems: state.libraryItems.filter(keep),
          libraryOptions: state.libraryOptions.filter(keep),
          offlineResumes,
          showSyncDialog:
            state.showSyncDialog &&
            (offlineResumes.length > 0 || missingIds.length > 0),
        }
      })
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
