import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import type { StoreApi } from 'zustand'
import type { ResumeListState } from '../types'
import { removeLibraryRows, offlineOptionsQuery } from '../library/queries'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { deleteResumes } from './delete-resumes'

export interface ResumeChangesSlice {
  isSyncing: boolean
  syncingIds: Set<string>
  _localDeletingIds: Set<string>
  removedLocalIds: ReadonlySet<string>
  removeSyncedResumes: (successIds: string[], missingIds?: string[]) => void
  deleteResumes: (
    targets: ResumeDeletionTarget[],
  ) => ReturnType<typeof deleteResumes>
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

      removeLibraryRows(removedLocalIds)
      set({ removedLocalIds })

      if (
        !missingIds.length &&
        client.getQueryData(offlineOptionsQuery.queryKey)?.length === 0
      )
        set({ showSyncDialog: false })
    },

    deleteResumes: (targets) => deleteResumes(set, get, targets),
  }
}
