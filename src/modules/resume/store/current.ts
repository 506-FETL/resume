import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

interface CurrentResumeState {
  resumeId: string | null
  resumeType: ResumeType | null
  setCurrentResume: (id: string, type: ResumeType) => void
  clearCurrentResume: () => void
}

/**
 * 当前编辑简历的 Store
 */
const useCurrentResumeStore = create<CurrentResumeState>()(
  persist<CurrentResumeState>(
    (set) => ({
      resumeId: null,
      resumeType: null,
      setCurrentResume: (id, type) => set({ resumeId: id, resumeType: type }),
      clearCurrentResume: () => set({ resumeId: null, resumeType: null }),
    }),
    {
      name: 'current-resume-storage',
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
)

export default useCurrentResumeStore
