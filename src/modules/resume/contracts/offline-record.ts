import type { DerivedStatus, VariantMetadata } from './schema/variant/types'
import type { PersistedResumeSnapshot } from './schema/persisted'
import type { ResumeType } from './schema/resume-type'

export type TransferMode = 'create' | 'retry' | 'existing'

export type TransferInsertStage = 'sending' | 'rejected' | 'existing'

export interface OfflineResumeRecord {
  resume_id: string
  display_name: string
  description?: string
  type: ResumeType
  created_at: string
  updated_at: string
  data: Partial<PersistedResumeSnapshot>
  parent_resume_id?: string | null
  linked_jd_text?: string | null
  derived_metadata?: VariantMetadata | null
  derived_status?: DerivedStatus | null
}
