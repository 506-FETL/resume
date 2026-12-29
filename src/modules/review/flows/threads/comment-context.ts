import { createContext, use } from 'react'
import { useStore } from 'zustand'
import type { ResumeCommentStoreState } from '@/modules/review/ui/store/types.ts'
import type { ResumeCommentContextValue } from './types'

export const ResumeCommentContext =
  createContext<ResumeCommentContextValue | null>(null)

export function useResumeCommentContext() {
  const context = use(ResumeCommentContext)

  if (!context)
    throw new Error(
      'useResumeCommentContext 必须在 ResumeCommentProvider 内使用',
    )

  return context
}

export function useResumeCommentStore<T>(
  selector: (state: ResumeCommentStoreState) => T,
) {
  const { store } = useResumeCommentContext()

  return useStore(store, selector)
}

export function useResumeCommentClient() {
  return useResumeCommentContext().client
}
