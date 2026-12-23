import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { VisibilityFormType } from '@/modules/resume/contracts/schema/visibility'
import type { CreateTemplateResumeInput } from '@/modules/creation/contracts/creation'

export type ResumeProfile = 'graduate' | 'experienced' | 'career-change'

export interface CreationTemplateSelection extends Pick<
  CreateTemplateResumeInput,
  'template' | 'example'
> {
  name: string
}

export type CreationContent = ResumeSchema & {
  order?: ORDERType[]
  visibility?: VisibilityFormType
}

export interface ImportDraft {
  displayName: string
  description: string
  sourceText: string
  sourceName: string
  content: CreationContent | null
  contentSource?: 'import' | 'profile' | 'template' | 'blank'
  creationMode?: 'local' | 'cloud'
  selectedTemplate?: CreationTemplateSelection
  unassignedText: string
  warnings: string[]
  profile: ResumeProfile
  updatedAt: string
  creation?: {
    operationId: string
    mode: 'local' | 'cloud'
    displayName: string
    description?: string
    selection?: CreationTemplateSelection
    submitted?: boolean
  }
}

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
