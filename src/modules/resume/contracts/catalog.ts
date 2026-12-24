import type { ResumeType } from './schema/resume-type'
import type { ResumeTemplateBinding } from './schema/template-binding'
import type { DerivedStatus, VariantMetadata } from './schema/variant/types'

export const RESUME_LIBRARY_PAGE_SIZE = 10

export type ResumeLibraryFilter = 'all' | 'roots' | 'variants' | 'pending'

export interface ResumeLibraryCloudCounts {
  all: number
  roots: number
  variants: number
  readyVariants: number
  pending: number
}

export interface ResumeListItem {
  templateBinding?: ResumeTemplateBinding | null
  resume_id: string
  created_at: string
  updated_at?: string
  type: ResumeType
  display_name?: string
  description?: string
  isOffline?: boolean
  parent_resume_id?: string | null
  linked_jd_excerpt?: string | null
  linked_jd_text?: string | null
  derived_metadata?: VariantMetadata | null
  derived_match_rate?: number | null
  derived_status?: DerivedStatus | null
}
