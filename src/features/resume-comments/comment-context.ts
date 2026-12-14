import { createContext, use, type ReactNode } from 'react'
import { useStore } from 'zustand'
import type { ResumeCommentStoreState } from './store/types.ts'
import type { ResumeCommentClient } from './api/client.ts'
import type { createResumeCommentStore } from './store/create-store.ts'

interface ResumeCommentContextValue {
  client: ResumeCommentClient
  store: ReturnType<typeof createResumeCommentStore>
  beforeWrite?: () => Promise<void>
  invalidateAccess?: (reason: 'stale_release' | 'share_unavailable') => void
  panelHeaderContent?: ReactNode
}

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
