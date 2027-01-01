import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import {
  type ResumeAppearanceConfig,
  type ResumeAppearancePatch,
  DEFAULT_RESUME_APPEARANCE,
  mergeResumeAppearance,
  normalizeResumeAppearance,
} from '@/modules/resume/contracts/schema/config/appearance'
import { create } from 'zustand'

interface ResumeConfigState {
  spacing: ResumeAppearanceConfig['spacing']
  spacingPreview: ResumeAppearanceConfig['spacing'] | null
  font: ResumeAppearanceConfig['font']
  theme: ResumeAppearanceConfig['theme']

  updateSpacing: (data: Partial<ResumeAppearanceConfig['spacing']>) => void
  beginSpacingPreview: () => void
  updateSpacingPreview: (
    data: Partial<ResumeAppearanceConfig['spacing']>,
  ) => void
  commitSpacingPreview: () => void
  discardSpacingPreview: () => void
  updateFont: (data: Partial<ResumeAppearanceConfig['font']>) => void
  updateTheme: (data: Partial<ResumeAppearanceConfig['theme']>) => void
  replaceConfig: (nextConfig: ResumeAppearancePatch) => void
  resetConfig: () => void
  hydrateFromSnapshot: (
    snapshot: Partial<PersistedResumeSnapshot> | null | undefined,
  ) => void
}

let persistResumeAppearance:
  | ((appearance: ResumeAppearancePatch) => void)
  | null = null

function applyAppearance(
  set: (
    updater: (state: ResumeConfigState) => Partial<ResumeConfigState>,
  ) => void,
  appearance: ResumeAppearancePatch,
) {
  set((state) => mergeResumeAppearance(state, appearance))
}

const useResumeConfigStore = create<ResumeConfigState>()((set, get) => ({
  ...DEFAULT_RESUME_APPEARANCE,
  spacingPreview: null,

  updateSpacing: (data) => {
    applyAppearance(set, { spacing: data })
    persistResumeAppearance?.({ spacing: data })
  },
  beginSpacingPreview: () => {
    set((state) =>
      state.spacingPreview ? {} : { spacingPreview: { ...state.spacing } },
    )
  },
  updateSpacingPreview: (data) => {
    set((state) =>
      state.spacingPreview
        ? { spacingPreview: { ...state.spacingPreview, ...data } }
        : {},
    )
  },
  commitSpacingPreview: () => {
    const preview = get().spacingPreview

    if (!preview) return

    const spacing = { ...preview }

    set({ spacing, spacingPreview: null })
    persistResumeAppearance?.({ spacing })
  },
  discardSpacingPreview: () => set({ spacingPreview: null }),
  updateFont: (data) => {
    applyAppearance(set, { font: data })
    persistResumeAppearance?.({ font: data })
  },
  updateTheme: (data) => {
    applyAppearance(set, { theme: data })
    persistResumeAppearance?.({ theme: data })
  },
  replaceConfig: (nextConfig) => applyAppearance(set, nextConfig),
  resetConfig: () =>
    set(() => ({ ...DEFAULT_RESUME_APPEARANCE, spacingPreview: null })),
  hydrateFromSnapshot: (snapshot) =>
    set(() => ({
      ...normalizeResumeAppearance(snapshot),
      spacingPreview: null,
    })),
}))

export function registerResumeConfigPersistence(
  handler: ((appearance: ResumeAppearancePatch) => void) | null,
) {
  persistResumeAppearance = handler
}

export default useResumeConfigStore
