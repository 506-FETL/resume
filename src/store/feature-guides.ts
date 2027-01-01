import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type FeatureGuideId = 'comments' | 'assistant-quote'

interface FeatureGuidesState {
  dismissed: Record<string, FeatureGuideId[]>
  dismiss: (account: string, id: FeatureGuideId) => void
}

export const useFeatureGuidesStore = create<FeatureGuidesState>()(
  persist(
    (set, get) => ({
      dismissed: {},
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
    },
  ),
)
