import type { VariantMetadata } from './schema/variant/types'
import type { PersistedResumeSnapshot } from './schema/persisted'

// 根稿深度为零。云端写入边界见 assert_resume_derivation。
export const MAX_VARIANT_DEPTH = 5

export type DraftBody = Partial<PersistedResumeSnapshot>

export type CloudDraftBody = DraftBody &
  Pick<PersistedResumeSnapshot, 'templateBinding'>

export interface NewVariant {
  parent_resume_id: string
  display_name: string
  description: string
  linked_jd_text: string
  derived_metadata: VariantMetadata
  derived_status: 'ready'
  snapshot: DraftBody
}

export interface DraftRevision {
  draftId: string
  revision: string
}
