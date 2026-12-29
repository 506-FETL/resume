import type {
  JobDetailField,
  JobDetails,
  JobApplicationProgress,
} from '../../contracts/reads'
import type {
  InterviewSubStage,
  JobApplication,
  StageDetail,
  TrackerActivity,
} from '../../contracts/jobs'
import { normalizeJobWorkflow } from '../../domain/process/workflow'
import type { TrackerRequestGuard } from '../../contracts/account'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { trackerLoginRequired, trackerProcessError } from '../process-error'

export async function readJobWorkflow(
  id: string,
  assertUser: TrackerRequestGuard,
): Promise<JobApplication | null> {
  const user = await readSessionOwner()

  assertUser(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('company')
    .select(
      'id,user_id,created_at,updated_at,workflow_revision,company,company_logo,tracker_company_id,recruitment_batch,referred_from_job_id,position,location,salary,job_url,resume_id,status,stage_details,interview_sub_stages,archived,next_action,next_action_date,activities,focused_at,job_submissions(id,is_primary,supplemented_at)',
    )
    .eq('user_id', user.id)
    .eq('id', id)
    .limit(1)

  assertUser(user.id)

  if (error) throw trackerProcessError(error, responseStatus)
  if (!data?.[0]) return null

  const { job_submissions, ...row } = data[0]
  const primary = job_submissions.find((record) => record.is_primary)

  return normalizeJobWorkflow({
    ...row,
    stage_details: row.stage_details as StageDetail[],
    interview_sub_stages: (row.interview_sub_stages ??
      []) as InterviewSubStage[],
    activities: row.activities as TrackerActivity[],
    has_submission: Boolean(primary),
    primary_submission_id: primary?.id ?? null,
    material_updated_at: primary?.supplemented_at ?? null,
    unresolved_submissions: job_submissions.length > 0 && !primary,
  })
}

export async function getCompanyDetailField(
  id: string,
  field: JobDetailField,
  assertUser: TrackerRequestGuard,
): Promise<JobDetails> {
  const user = await readSessionOwner()

  assertUser(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('company')
    .select(field === 'contacts' ? 'contacts' : 'jd_text,jd_updated_at,source')
    .eq('user_id', user.id)
    .eq('id', id)
    .single<JobDetails>()

  assertUser(user.id)

  if (error) throw trackerProcessError(error, responseStatus)

  return data
}

export async function getCompanyProgressById(
  id: string,
  assertUser?: TrackerRequestGuard,
): Promise<JobApplicationProgress | null> {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('company')
    .select(
      'workflow_revision,next_action,next_action_date,status,stage_details,interview_sub_stages,activities,updated_at,job_submissions(id,is_primary,supplemented_at)',
    )
    .eq('user_id', user.id)
    .eq('id', id)
    .maybeSingle()

  assertUser?.(user.id)

  if (error) throw trackerProcessError(error, responseStatus)
  if (!data) return null

  const { job_submissions, ...progress } = data
  const primary = job_submissions.find((record) => record.is_primary)

  return {
    ...progress,
    interview_sub_stages: progress.interview_sub_stages ?? [],
    has_submission: Boolean(primary),
    primary_submission_id: primary?.id ?? null,
    material_updated_at: primary?.supplemented_at ?? null,
    unresolved_submissions: job_submissions.length > 0 && !primary,
  } as JobApplicationProgress
}
