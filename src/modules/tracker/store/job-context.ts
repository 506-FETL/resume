import { create } from 'zustand'
import type { JobContext } from '@/modules/tracker/contracts/job-reference'

export type { JobContext } from '@/modules/tracker/contracts/job-reference'

export const useJobContextStore = create<{
  context: JobContext | null
  setContext: (context: JobContext | null) => void
}>((set) => ({
  context: null,
  setContext: (context) => set({ context }),
}))
