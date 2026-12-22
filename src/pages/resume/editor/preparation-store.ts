import type { ORDERType } from '@/modules/resume/contracts/snapshot'
import type { CheckTarget } from '@/modules/optimization/domain/checks/types'
import { create } from 'zustand'

interface PreparationUiState {
  entries: Partial<Record<ORDERType, string>>
  selectEntry: (section: ORDERType, entryId: string) => void
  toolbarSlot: HTMLDivElement | null
  setToolbarSlot: (slot: HTMLDivElement | null) => void
  panelOpen: boolean
  setPanelOpen: (open: boolean) => void
  editRequest: {
    resumeId: string
    section: ORDERType
    version: number
    target?: CheckTarget
    fromPaper?: boolean
  } | null
  requestEdit: (
    resumeId: string,
    section: ORDERType,
    target?: CheckTarget,
    fromPaper?: boolean,
  ) => void
  clearEditRequest: () => void
}

/** 编辑器在检查弹窗关闭后接收请求，打开桌面编辑栏或手机抽屉。 */
export const usePreparationUiStore = create<PreparationUiState>((set) => ({
  entries: {},
  selectEntry: (section, entryId) =>
    set((state) => ({ entries: { ...state.entries, [section]: entryId } })),
  toolbarSlot: null,
  setToolbarSlot: (toolbarSlot) => set({ toolbarSlot }),
  panelOpen: false,
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  editRequest: null,
  requestEdit: (resumeId, section, target, fromPaper) =>
    set((state) => ({
      editRequest: {
        resumeId,
        section,
        target,
        fromPaper,
        version: (state.editRequest?.version ?? 0) + 1,
      },
    })),
  clearEditRequest: () => set({ editRequest: null }),
}))
