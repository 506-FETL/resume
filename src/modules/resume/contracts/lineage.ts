import type { DerivedStatus } from './schema/variant/types'

export interface ResumeLineageEntry {
  resumeId: string
  displayName: string
  derivedStatus: DerivedStatus | null
  generatedAt: string | null
  jdSnippet: string | null
  matchRate: number | null
  children: ResumeLineageEntry[]
}

export type ReadResumeTree = (
  currentResumeId: string,
  limits: { maxDepth: number; excerptLength: number },
) => Promise<ResumeLineageEntry>
