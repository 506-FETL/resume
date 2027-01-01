import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { ResumeProfile } from '@/modules/resume/creation/contracts/drafts'

export interface ContentEvidence {
  id: string
  kind: 'example' | 'ai'
  section: ORDERType
  text: string
}

export interface PreparationRecord {
  sourceText?: string
  sourceName?: string
  unassignedText?: string
  profile?: ResumeProfile
  evidence: ContentEvidence[]
  resolutions: Record<string, { signature: string; reason: string }>
}
