import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

interface CurrentResumeState {
  resumeId: string | null
  setCurrentResume: (id: string) => void
  clearCurrentResume: () => void
}

const useCurrentResumeStore = create<CurrentResumeState>()(
  persist(
    (set) => ({
      resumeId: null,
      setCurrentResume: (resumeId) => set({ resumeId }),
      clearCurrentResume: () => set({ resumeId: null }),
    }),
    {
      name: 'current-resume-storage',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      partialize: ({ resumeId }) => ({ resumeId }),
    },
  ),
)

export default useCurrentResumeStore
