import type { TrackerAccountScope } from './account'
import { WorkflowRevisionConflict } from './errors'
import type { JobApplication } from './jobs'

export type JobDeletionTarget = Pick<
  JobApplication,
  | 'id'
  | 'user_id'
  | 'company'
  | 'position'
  | 'created_at'
  | 'updated_at'
  | 'workflow_revision'
  | 'focused_at'
  | 'primary_submission_id'
  | 'material_updated_at'
> & { scope: TrackerAccountScope }

export type JobFieldsPatch = Partial<
  Omit<JobApplication, 'id' | 'created_at' | 'user_id'>
>

// 普通资料命令不接收回执字段、流程快照或权限信息。
export type EditableJobFields = Partial<
  Pick<
    JobApplication,
    | 'resume_id'
    | 'position'
    | 'location'
    | 'salary'
    | 'job_url'
    | 'archived'
    | 'contacts'
    | 'jd_text'
    | 'source'
    | 'recruitment_batch'
    | 'focused_at'
    | 'tracker_company_id'
    | 'next_action'
    | 'next_action_date'
  >
>

export type JobPatchFactory = (
  job: Readonly<JobApplication>,
) => EditableJobFields

export type CreateJobInput = Omit<
  JobApplication,
  | 'id'
  | 'created_at'
  | 'workflow_revision'
  | 'workflowLoaded'
  | 'board_rank'
  | 'updated_at'
  | 'user_id'
  | 'tracker_company_id'
  | 'focused_at'
  | 'primary_submission_id'
  | 'material_updated_at'
> & { tracker_company_id: string | null }

export type TimelineNoteCommand =
  | { kind: 'add'; text: string }
  | { kind: 'edit'; id: string; text: string; original: string }
  | { kind: 'remove'; notes: ReadonlyMap<string, string> }

// 这些字段共同构成一个流程快照。摘要修订只能用于核对来源，不得替换已加载正文的修订。
export const WORKFLOW_FIELDS = [
  'status',
  'activities',
  'stage_details',
  'interview_sub_stages',
  'next_action',
  'next_action_date',
] as const

export function isWorkflowWrite(patch: JobFieldsPatch) {
  return WORKFLOW_FIELDS.some((field) => field in patch)
}

export function workflowRevision(
  job?: Pick<JobApplication, 'workflow_revision' | 'workflowLoaded'>,
) {
  if (job?.workflowLoaded === false) throw new WorkflowRevisionConflict()

  return storedWorkflowRevision(job?.workflow_revision)
}

export function storedWorkflowRevision(revision?: number) {
  if (
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  )
    throw new WorkflowRevisionConflict()

  return revision
}

export function assertWorkflowRevision(job: JobApplication, expected: number) {
  if (workflowRevision(job) !== expected) throw new WorkflowRevisionConflict()
}
