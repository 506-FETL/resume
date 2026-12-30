import type { AiConversation } from '@/modules/assistant/contracts/types'

export const SUMMARY_FIELDS =
  'id,user_id,title,resume_id,created_at,updated_at,metadata_revision'

// 行 → camelCase 映射
export function mapConversation(row: {
  id: string
  metadata_revision: number
  resume_id: string | null
  user_id: string
  title: string
  created_at: string
  updated_at: string
}): AiConversation {
  return {
    id: row.id,
    metadataRevision: row.metadata_revision,
    cloudResumeId: row.resume_id ?? null,
    userId: row.user_id,
    title: row.title,
    resumeId: row.resume_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
