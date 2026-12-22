import type { ResumeSchema } from '@/modules/resume/contracts/snapshot'

export interface JobSectionMatch {
  sectionKey: keyof ResumeSchema
  sectionLabel: string
  matchedKeywords: string[]
  analysis: string
}

export interface JobDescriptionComparisonResult {
  summary: string
  strengths: string[]
  risks: string[]
  extractedKeywords: string[]
  recommendations: string[]
  sectionMatches: JobSectionMatch[]
}
