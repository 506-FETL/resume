import type { JobApplicationProgress } from '../../contracts/reads'
import type {
  InterviewSubStage,
  JobApplication,
  StageDetail,
  TrackerActivity,
} from '../../contracts/jobs'
import { normalizeJobWorkflow } from '../../domain/process/workflow'
import supabase from '@/lib/transport/supabase/client'
import { trackerOwner } from '../owner'
import { trackerProcessError } from '../process-error'

type SubmissionReference = { id: string; supplemented_at: string | null } | null

export async function readJobWorkflow(
  id: string,
): Promise<JobApplication | null> {
  const owner = trackerOwner()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('company')
    .select(
      'id,user_id,created_at,updated_at,workflow_revision,company,company_logo,tracker_company_id,recruitment_batch,referred_from_job_id,position,location,salary,job_url,resume_id,status,stage_details,interview_sub_stages,archived,next_action,next_action_date,activities,contacts,jd_text,jd_updated_at,source,focused_at,job_submissions(id,supplemented_at)',
    )
    .eq('user_id', owner)
    .eq('id', id)
    .limit(1)

  if (error) throw trackerProcessError(error, responseStatus)
  if (!data?.[0]) return null

  const { job_submissions, ...row } = data[0]
  const submission = job_submissions as unknown as SubmissionReference

  return normalizeJobWorkflow({
    ...row,
    workflowLoaded: true,
    stage_details: row.stage_details as StageDetail[],
    interview_sub_stages: (row.interview_sub_stages ??
      []) as InterviewSubStage[],
    activities: row.activities as TrackerActivity[],
    has_submission: Boolean(submission),
    primary_submission_id: submission?.id ?? null,
    material_updated_at: submission?.supplemented_at ?? null,
  })
}

export async function getCompanyProgressById(
  id: string,
): Promise<JobApplicationProgress | null> {
  const owner = trackerOwner()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('company')
    .select(
      'workflow_revision,next_action,next_action_date,status,stage_details,interview_sub_stages,activities,updated_at,job_submissions(id,supplemented_at)',
    )
    .eq('user_id', owner)
    .eq('id', id)
    .maybeSingle()

  if (error) throw trackerProcessError(error, responseStatus)
  if (!data) return null

  const { job_submissions, ...progress } = data
  const submission = job_submissions as unknown as SubmissionReference

  return {
    ...progress,
    interview_sub_stages: progress.interview_sub_stages ?? [],
    has_submission: Boolean(submission),
    primary_submission_id: submission?.id ?? null,
    material_updated_at: submission?.supplemented_at ?? null,
  } as JobApplicationProgress
}
