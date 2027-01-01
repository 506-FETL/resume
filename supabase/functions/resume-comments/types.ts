import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.103.0'
import type { AccessKind, ActorKind } from './bootstrap/bootstrap-types.ts'
import type { VersionCommentScope } from '../shared/review/version-scope.ts'

export type AdminClient = SupabaseClient

export interface AccessScopeRow extends VersionCommentScope {
  kind: 'version'
  next_event_seq: number
  archived_at: null
}

export interface CollaborationDocumentRow {
  document_data: string
  heads: string[]
  document_version: number
  updated_at: string
}

export interface ResolvedAccess {
  kind: AccessKind
  scope: AccessScopeRow
  userId: string | null
  actorKind: ActorKind | null
  actorId: string | null
  actorKey: string | null
  share: { id: string } | null
  releaseId: string | null
  versionId: number
  canWrite: boolean
  canManageAll: boolean
}
