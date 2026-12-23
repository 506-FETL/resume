import type { ORDERType } from './fields'
import type { PersistedResumeSnapshot } from './schema/persisted'
import type { ResumeType } from './schema/resume-type'
import type { VisibilityFormType } from './schema/visibility'

// 正文投影按 UTC 日固化，历史和评论始终优先沿用版本保存的参考日。
export function resumeReferenceDate(at: Date) {
  return at.toISOString().slice(0, 10)
}

export type ResumeVersionSourceType =
  | 'manual'
  | 'autosave'
  | 'restore'
  | 'ai_optimize'
  | 'import'

export interface HistoryVersionDeletion {
  ownerId: string
  resumeId: string
  resumeName: string | null
  versionId: number
  versionNo: number
  name: string | null
  revision: string
  events: [string, number][]
}

export type RestoreStrategy = 'with_backup' | 'without_backup'

export type ResumeVersionStatus = 'active' | 'frozen'

export type ResumeSnapshot = PersistedResumeSnapshot

// 版本元信息（不含 snapshot）——列表查询与 store 列表项使用
export interface ResumeHistoryVersionMeta {
  id: number
  created_at: string
  updated_at: string
  user_id: string
  resume_id: string
  version_no: number
  version_name: string | null
  description: string | null
  milestone_name: string | null
  source_type: ResumeVersionSourceType
  tags: string[] | null
  content_hash: string | null
  base_updated_at: string | null
  company_id: string | null
  submitted_at: string | null
  status: ResumeVersionStatus
  document_revision: number
  projection_reference_date: string
}

// 轻量列表行（DB 返回，无 snapshot）与归一后的列表项
export type ResumeHistoryVersionListRow = Pick<
  ResumeHistoryVersionMeta,
  | 'id'
  | 'version_no'
  | 'version_name'
  | 'description'
  | 'milestone_name'
  | 'source_type'
  | 'tags'
  | 'created_at'
  | 'updated_at'
  | 'company_id'
  | 'submitted_at'
  | 'projection_reference_date'
>

export type ResumeHistoryVersionListItem = ResumeHistoryVersionListRow & {
  // 展示层会去重、修剪标签。比较数据库原值时需要保留旧格式。
  storedTags?: string[] | null
}

export type LatestHistoryVersion = Pick<
  ResumeHistoryVersionMeta,
  'id' | 'version_no' | 'content_hash'
>

export type ResumeVersionListItem = Pick<
  ResumeHistoryVersionMeta,
  | 'id'
  | 'status'
  | 'version_no'
  | 'version_name'
  | 'milestone_name'
  | 'projection_reference_date'
>

// 完整版本行/记录（含 snapshot）——create/update/restore 返回、按需加载后使用
export type ResumeHistoryVersionRow = ResumeHistoryVersionMeta & {
  snapshot: ResumeSnapshot | Record<string, unknown>
}

export type ResumeHistoryVersionRecord = ResumeHistoryVersionMeta & {
  snapshot: ResumeSnapshot
}

export interface ResumeHistoryShareReleaseRow {
  resume_id: string
  version_no: number
  version_name: string | null
  milestone_name: string | null
  created_at: string
  snapshot: ResumeSnapshot | Record<string, unknown>
  status: ResumeVersionStatus
  document_revision: number
  projection_reference_date: string
}

export interface ResumeHistoryResumeRecord {
  resume_id: string
  updated_at: string | null
  display_name: string | null
  description: string | null
  type: ResumeType | null
  basics: Record<string, unknown> | null
  job_intent: Record<string, unknown> | null
  application_info: Record<string, unknown> | null
  edu_background: Record<string, unknown> | null
  work_experience: Record<string, unknown> | null
  internship_experience: Record<string, unknown> | null
  campus_experience: Record<string, unknown> | null
  project_experience: Record<string, unknown> | null
  skill_specialty: Record<string, unknown> | null
  honors_certificates: Record<string, unknown> | null
  self_evaluation: Record<string, unknown> | null
  hobbies: Record<string, unknown> | null
  order: ORDERType[] | string[] | null
  visibility: VisibilityFormType | Record<string, boolean> | null
  spacing: Record<string, unknown> | null
  font: Record<string, unknown> | null
  theme: Record<string, unknown> | null
  template_binding: Record<string, unknown> | null
}

export type ResumeHistoryOptionRecord = Pick<
  ResumeHistoryResumeRecord,
  'resume_id' | 'updated_at' | 'display_name' | 'description' | 'type'
>

export interface ResumeHistoryVersionSummaryRecord {
  id: number
  resume_id: string
  version_no: number
  created_at: string
  source_type: ResumeVersionSourceType
  milestone_name: string | null
}

export interface FreezeShareVersionCommand {
  operationId: string
  resumeId: string
  versionName: string
  companyId: string | null
  snapshot: ResumeSnapshot
  projectionReferenceDate: string
}

export class VersionFreezeRejected extends Error {
  readonly reason: 'conflict' | 'removed' | 'invalid' | 'denied' | 'rolled-back'

  constructor(reason: VersionFreezeRejected['reason'], message: string) {
    super(message)
    this.reason = reason
  }
}

export interface CreateResumeHistoryVersionInput {
  resume_id: string
  version_name?: string | null
  description?: string | null
  milestone_name?: string | null
  source_type?: 'manual' | 'ai_optimize'
  tags?: string[]
  snapshot: ResumeSnapshot | Record<string, unknown>
  content_hash?: string | null
  base_updated_at?: string | null
  company_id?: string | null
  submitted_at?: string | null
}

export interface UpdateResumeHistoryVersionInput {
  version_name?: string | null
  description?: string | null
  milestone_name?: string | null
  tags?: string[]
  company_id?: string | null
  submitted_at?: string | null
}

export type RestoreResumeHistoryVersionInput = {
  ownerId: string
  operationId: string
  resumeId: string
  targetVersion: Pick<
    ResumeHistoryVersionListItem,
    'id' | 'version_no' | 'updated_at'
  >
  currentUpdatedAt: string | null
} & (
  | {
      strategy: 'with_backup'
      currentSnapshot: ResumeSnapshot
      currentContentHash?: string
    }
  | {
      strategy: 'without_backup'
      currentSnapshot?: never
      currentContentHash?: never
    }
)
