import type { StoreApi } from 'zustand'
import type { HistoryStoreState } from './types'

export interface HistoryUiSlice {
  saveDialogOpen: boolean
  setSaveDialogOpen: (open: boolean) => void
  savingCurrent: boolean
  savingMetadata: boolean
  restoring: boolean
  deletingVersionId: number | null
}

type Set = StoreApi<HistoryStoreState>['setState']

export function createHistoryUiSlice(set: Set): HistoryUiSlice {
  return {
    saveDialogOpen: false,
    setSaveDialogOpen: (open) => set({ saveDialogOpen: open }),
    savingCurrent: false,
    savingMetadata: false,
    restoring: false,
    deletingVersionId: null,
  }
}
