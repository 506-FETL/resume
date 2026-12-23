import type { CommentAnchorDocument } from '@/modules/review/contracts/anchors'
import type {
  TemplateDefinition,
  PublishedTemplateManifest,
} from '@/modules/template/contracts/manifest'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'

export type SharePurpose = 'review' | 'application' | 'showcase'

export interface ResumeShareSnapshotSource {
  snapshot: PersistedResumeSnapshot
  templateManifest: PublishedTemplateManifest
  displayName: string | null
}

export type ShareVersionSelection =
  | { kind: 'current' }
  | { kind: 'history'; versionId: number }

export type ShareVersionSource =
  | { kind: 'current' }
  | {
      kind: 'history'
      versionId: number | null
      versionNo: number
      versionLabel: string
      versionCreatedAt: string
    }

export type ResolvedShareVersionSource =
  | { kind: 'current' }
  | {
      kind: 'history'
      versionId: number
      versionNo: number
      versionLabel: string
      versionCreatedAt: string
    }

export interface ResolvedResumeShareRelease extends ResumeShareSnapshotSource {
  source: ResolvedShareVersionSource
  versionId: number
  documentRevision: number
  projectionReferenceDate: string
  commentAnchorDocument: CommentAnchorDocument
  commentDocumentHash: string
}

export interface CreateShareReleaseSource {
  selection: ShareVersionSelection
  displayName: string | null
  getCurrentSource?: CurrentResumeShareSnapshotProvider
}

export interface ResumeShareReleaseSummary {
  id: string
  releaseNo: number
  displayName: string | null
  source: ShareVersionSource
  createdAt: string
}

export interface ResumeShareReviewRelease {
  id: string
  shareId: string
  releaseNo: number
  shareLabel: string | null
  displayName: string | null
  archivedAt: string | null
  isCurrent: boolean
  createdAt: string
}

export type ReadPublishedTemplate = (
  manifest: unknown,
) => Promise<TemplateDefinition>

export interface ResumeShareReviewPayload {
  snapshot: PersistedResumeSnapshot
  templateDefinition: TemplateDefinition
  displayName: string | null
}

export type CurrentResumeShareSnapshotProvider = (
  resumeId: string,
) => Promise<ResumeShareSnapshotSource>

export interface ResumeShareVersionSourceColumns {
  source_kind: 'current' | 'history'
  source_version_id: number | null
  source_version_no: number | null
  source_version_label: string | null
  source_version_created_at: string | null
}

/** resume_shares 表行（owner 侧可见字段，不包含 password_hash） */
export interface ResumeShareRecord {
  purpose: SharePurpose | null
  showPhone: boolean
  showEmail: boolean
  id: string
  resume_id: string
  user_id: string
  token: string
  label: string | null
  display_name: string | null
  is_active: boolean
  /** 是否设了密码（owner 侧只需知道有无，不需要 hash 本身） */
  has_password: boolean
  expires_at: string | null
  view_count: number
  last_viewed_at: string | null
  created_at: string
  updated_at: string
  settings_revision: number
  currentReleaseId: string
  currentRelease: ResumeShareReleaseSummary
  versionId: number
  documentRevision: number
  allowComments: boolean
  archivedAt: string | null
  source: ShareVersionSource
}

/** 新建分享链接的可选项 */
export interface CreateShareOptions {
  recovery?: { kind: 'retry' | 'recover' | 'replace'; operationId: string }
  jobId?: string
  purpose?: SharePurpose
  showPhone?: boolean
  showEmail?: boolean
  label?: string | null
  password?: string | null
  expiresAt?: string | null
  allowComments?: boolean
}

/** 匿名访问分享页的读取结果 */
export interface ShareViewResult {
  sourceKind?: 'current' | 'history'
  contentRevision?: string
  notModified?: boolean
  needPassword?: boolean
  wrongPassword?: boolean
  rateLimited?: boolean
  snapshot?: PersistedResumeSnapshot
  templateDefinition?: TemplateDefinition
  displayName?: string | null
  shareId?: string
  releaseId?: string
  releaseNo?: number
  versionId?: number
  documentRevision?: number
  allowComments?: boolean
  projectionReferenceDate?: string
  commentScopeId?: string
  commentPrivacy?: string
  commentAccessToken?: string
  commentAccessExpiresAt?: string
  unavailable?: boolean
}
