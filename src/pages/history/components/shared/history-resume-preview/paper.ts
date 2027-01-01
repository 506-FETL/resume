import type { ResumeDocumentState } from '@/modules/template/ui/pagination/types'
import type { ResumeSnapshot } from '@/modules/resume/contracts/history'
import { createContext, useMemo } from 'react'

export interface HistoryPaper {
  snapshot: ResumeSnapshot
  projectionDate: string
  viewport: string
  pages: HTMLDivElement
  width: number
  height: number
  state: ResumeDocumentState
}

interface PaperCache {
  resumeId: string
  paper?: HistoryPaper
}

export const HistoryPaperContext = createContext<PaperCache | null>(null)

export function useHistoryPaperCache(resumeId: string) {
  return useMemo<PaperCache>(() => ({ resumeId }), [resumeId])
}

export function paperViewport() {
  return [
    window.innerWidth,
    window.devicePixelRatio,
    document.documentElement.classList.contains('dark'),
  ].join(':')
}
