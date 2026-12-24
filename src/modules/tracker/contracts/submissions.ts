import type { BoardPlacementPayload } from './jobs'
import type { TemplateDefinition } from '@/modules/template/contracts/manifest'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'

export type SubmissionMaterialKind = 'pending' | 'platform' | 'file'

type SavedMaterial =
  | {
      materialKind: 'file'
      file: File
      resumeId?: never
      versionId?: never
      sourceUpdatedAt?: never
    }
  | ({ materialKind: 'platform'; resumeId: string; file?: never } & (
      | { versionId: number; sourceUpdatedAt?: never }
      | { versionId?: never; sourceUpdatedAt: string }
    ))

export type SubmissionMaterialInput =
  | SavedMaterial
  | {
      materialKind: 'pending'
      file?: never
      resumeId?: never
      versionId?: never
      sourceUpdatedAt?: never
    }

export type SubmissionInput = SubmissionMaterialInput & {
  expectedWorkflowRevision: number
  boardPlacement?: BoardPlacementPayload
  id: string
  jobId: string
  submittedOn: string | null
  channel: string | null
  note: string | null
}

export type SubmissionTarget = {
  jobId: string
  requestId: string
} & (
  | { correctingRecord?: undefined; expectedWorkflowRevision: number }
  | { correctingRecord: JobSubmission; expectedWorkflowRevision?: never }
)

export type SubmissionCorrection = {
  jobId: string
  reason: string
  operationId: string
  expectedSupplementedAt: string | null
} & SavedMaterial

export interface JobSubmission {
  id: string
  user_id: string
  job_id: string
  submitted_on: string | null
  channel: string | null
  note: string | null
  created_at: string
  supplemented_at: string | null
  jd_updated_at: string | null
  material_kind: SubmissionMaterialKind
  resume_id: string | null
  version_id: number | null
  file_name: string | null
  file_mime: string | null
  file_size: number | null
  is_primary: boolean
}

export type JobSubmissionState =
  | { kind: 'none' }
  | { kind: 'ready'; primary: JobSubmission; legacy: JobSubmission[] }
  | { kind: 'needs-resolution'; legacy: JobSubmission[] }

export interface SubmissionRevision {
  id: string
  submission_id: string
  created_at: string
  reason: string
}

export type JobSubmissionMaterial = {
  submittedOn: string | null
  channel: string | null
  note: string | null
  jdText: string | null
  jdUpdatedAt: string | null
} & (
  | { kind: 'pending' }
  | {
      kind: 'platform'
      snapshot: PersistedResumeSnapshot
      definition: TemplateDefinition
      projectionReferenceDate: string
    }
  | {
      kind: 'file'
      file: Blob
      fileName: string
      fileMime: string
      fileSize: number
    }
)
