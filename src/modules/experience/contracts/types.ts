import type { ExperienceSourceRelation as SourceRelation } from '../../../../supabase/functions/shared/experience-source-contract'

export type ExperienceSourceRelation = SourceRelation & {
  usedFileVersion?: true
  expectedRelationVersionId?: string | null
}

export type {
  ExperienceSourceKind,
  ExperienceSourceMetadata,
  ExperienceSourceBlock,
  ExperienceSourceReference,
  ExperienceRelationChange,
  ExperienceSource,
  ExtractedExperienceFile,
  ExperienceSourceVersion,
  ExperienceSaveResult,
  ExperienceSourceReadResult,
  ExperienceSearchMatch,
  ExperienceOperation,
} from '../../../../supabase/functions/shared/experience-source-contract'

export class ExperienceSourceError extends Error {
  readonly code: string
  readonly outcome: 'rejected' | 'unknown'
  readonly currentName?: string

  constructor(
    message: string,
    code: string,
    outcome: 'rejected' | 'unknown' = 'rejected',
    currentName?: string,
  ) {
    super(message)
    this.name = 'ExperienceSourceError'
    this.code = code
    this.outcome = outcome
    this.currentName = currentName
  }
}
