import type { RewriteAction } from '@/modules/optimization/contracts/rewrite-request'

export type {
  RewriteAction,
  RewriteSectionKey,
  RewriteFieldContext,
  RewriteRequestArgs,
} from '@/modules/optimization/contracts/rewrite-request'

export interface RewriteCandidate {
  id: string
  title: string
  html: string
  notes?: string
}

export type RewriteSessionStatus =
  | 'idle'
  | 'waiting_jd'
  | 'streaming'
  | 'success'
  | 'error'

export interface RewriteSessionState {
  status: RewriteSessionStatus
  action: RewriteAction | null
  candidates: RewriteCandidate[]
  errorMessage: string | null
  jdDraft: string
}

export interface RewriteSelection {
  from: number
  to: number
  text: string
  html: string
}
