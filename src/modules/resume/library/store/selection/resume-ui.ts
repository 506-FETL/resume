import { normalizeResumeLibraryQuery } from '../../domain/search'
import type { StoreApi } from 'zustand'
import type { ResumeListState } from '../types'
import type { ResumeLibraryFilter } from '@/modules/resume/contracts/catalog'

export interface ResumeUiSlice {
  showSyncDialog: boolean
  setShowSyncDialog: (show: boolean) => void
  filterMode: ResumeLibraryFilter
  librarySearchInput: string
  libraryQuery: string
  libraryPage: number
  setLibraryFilter: (mode: ResumeLibraryFilter) => void
  setLibraryQuery: (value: string) => void
  setLibrarySearchInput: (value: string) => void
  derivePendingFor: string | null
  deriveRequestId: number
  openDeriveFor: (id: string | null) => void
  derivedJobsOpen: boolean
  setDerivedJobsOpen: (open: boolean) => void
}

type Set = StoreApi<ResumeListState>['setState']

export function createResumeUiSlice(set: Set): ResumeUiSlice {
  return {
    showSyncDialog: false,
    setShowSyncDialog: (show) => set({ showSyncDialog: show }),
    filterMode: 'all',
    librarySearchInput: '',
    libraryQuery: '',
    libraryPage: 1,
    setLibraryFilter: (filterMode) => set({ filterMode, libraryPage: 1 }),
    setLibrarySearchInput: (librarySearchInput) => set({ librarySearchInput }),
    setLibraryQuery: (value) =>
      set((state) => {
        const libraryQuery = normalizeResumeLibraryQuery(value)

        return state.libraryQuery === libraryQuery
          ? state
          : { libraryQuery, libraryPage: 1 }
      }),
    derivePendingFor: null,
    deriveRequestId: 0,
    openDeriveFor: (id) =>
      set((state) => ({
        derivePendingFor: id,
        deriveRequestId: state.deriveRequestId + Number(id !== null),
      })),
    derivedJobsOpen: false,
    setDerivedJobsOpen: (open) => set({ derivedJobsOpen: open }),
  }
}
