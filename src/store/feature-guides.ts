import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type FeatureGuideId = 'comments' | 'assistant-quote'

interface FeatureGuidesState {
  dismissed: Record<string, FeatureGuideId[]>
  active: { id: FeatureGuideId; session: string; step: number } | null
  move: (id: FeatureGuideId, session: string, step: number) => void
  release: () => void
  dismiss: (account: string, id: FeatureGuideId) => void
}

export const useFeatureGuidesStore = create<FeatureGuidesState>()(
  persist(
    (set, get) => ({
      dismissed: {},
      active: null,
      move: (id, session, step) => {
        const { active } = get()

        if (!active || active.session === session)
          set({ active: { id, session, step } })
      },
      release: () => set({ active: null }),
      dismiss: (account, id) => {
        const previous = get().dismissed[account] ?? []

        if (previous.includes(id)) return

        set((state) => ({
          dismissed: { ...state.dismissed, [account]: [...previous, id] },
        }))
      },
    }),
    {
      name: 'gresume-feature-guides-v1',
      version: 1,
      migrate: () => ({ dismissed: {} }),
      storage: createJSONStorage(() => localStorage),
      partialize: ({ dismissed }) => ({ dismissed }),
    },
  ),
)
