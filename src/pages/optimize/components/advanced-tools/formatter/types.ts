import type { Severity, Suggestion } from '@/pages/optimize/types'

export interface ReviewItem {
  id: string
  title: string
  severity: Severity
  field: string
  reason: string
  suggestion: Suggestion
  original: Suggestion
  stale: boolean
  ready: boolean
  conflict: boolean
  synced: boolean
}

export type Edits = Record<string, Suggestion>
