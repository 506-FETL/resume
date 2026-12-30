import type { ShareCommentAccess } from './hooks/use-share-comment-access'
import type { TemplateDefinition } from '@/modules/template/domain/definition-schema'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'

export type ViewState =
  | { phase: 'loading' }
  | { phase: 'password'; wrong: boolean; rateLimited: boolean; error?: string }
  | { phase: 'error' }
  | {
      sourceKind: 'current' | 'history'
      contentRevision?: string
      accessToken?: string
      accessExpiresAt: number
      phase: 'ready'
      snapshot: PersistedResumeSnapshot
      templateDefinition: TemplateDefinition
      displayName: string | null
      shareId: string
      releaseId: string
      releaseNo: number | null
      versionId: number
      documentRevision: number
      projectionReferenceDate: string | undefined
      commentAccess: ShareCommentAccess | null
    }
  | { phase: 'unavailable' }
