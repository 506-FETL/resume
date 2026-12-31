import { invokeSubmission } from '../submissions/invoke'
import { jobChanges } from '@/modules/tracker/application/changes'
import type {
  JobApplication,
  ReopenProcessInput,
} from '@/modules/tracker/contracts/jobs'
import { normalizeJobWorkflow } from '@/modules/tracker/domain/process/workflow'
import supabase from '@/lib/transport/supabase/client'
import { trackerOwner } from '../owner'
import { trackerLoginRequired, trackerProcessError } from '../process-error'
import { TrackerProcessError } from '../../contracts/errors'
import {
  isWorkflowWrite,
  workflowRevision,
  type CreateJobInput,
  type JobFieldsPatch,
} from '../../contracts/commands'

// 创建新公司/职位
export async function createCompany(
  jobData: CreateJobInput,
): Promise<JobApplication> {
  const owner = trackerOwner()

  const { data, error, status } = await supabase.rpc('create_tracker_process', {
    p_job: normalizeJobWorkflow(jobData),
  })

  if (error) {
    throw trackerProcessError(error, status)
  }

  jobChanges.publish(owner)

  return normalizeJobWorkflow(data)
}

export async function updateCompany(
  id: string,
  updates: JobFieldsPatch,
  current: JobApplication,
): Promise<JobApplication> {
  const owner = trackerOwner()

  if (owner !== current.user_id || current.id !== id)
    throw trackerLoginRequired()

  const workflow = isWorkflowWrite(updates)
  const keys = Object.keys(updates) as (keyof JobFieldsPatch)[]

  const fields = [
    ...new Set([
      ...keys,
      'updated_at',
      ...(workflow ? ['workflow_revision'] : []),
      ...('tracker_company_id' in updates ? ['company', 'company_logo'] : []),
      ...('jd_text' in updates ? ['jd_updated_at', 'source'] : []),
      ...('stage_details' in updates ? ['status', 'activities'] : []),
      ...('interview_sub_stages' in updates ? ['status'] : []),
    ]),
  ].join(',')

  const query = workflow
    ? supabase.rpc('write_tracker_workflow', {
        p_expected_revision: workflowRevision(current),
        p_job_id: id,
        p_patch: updates,
      })
    : supabase.from('company').update(updates).eq('id', id).eq('user_id', owner)

  const { data, error, status } = await query
    .select(fields)
    .single<JobApplication>()

  if (error) throw trackerProcessError(error, status)

  jobChanges.publish(owner)

  return normalizeJobWorkflow({ ...current, ...data })
}

export async function deleteCompany(ids: string[]) {
  const result = await invokeSubmission({ action: 'delete-jobs', ids })

  if (result?.deleted !== ids.length)
    throw new TrackerProcessError('无法确认删除结果，请刷新后核对。')
}

export async function reopenTrackerProcess(input: ReopenProcessInput) {
  const owner = trackerOwner()

  const { data, error, status } = await supabase
    .rpc('reopen_tracker_process', {
      p_job_id: input.jobId,
      p_target: input.target,
      p_date: input.date,
      p_reason: input.reason,
    })
    .select(
      'workflow_revision,next_action,next_action_date,status,stage_details,interview_sub_stages,activities,archived,updated_at',
    )
    .single<
      Pick<
        JobApplication,
        | 'status'
        | 'workflow_revision'
        | 'next_action'
        | 'next_action_date'
        | 'stage_details'
        | 'interview_sub_stages'
        | 'activities'
        | 'archived'
        | 'updated_at'
      >
    >()

  if (error) throw trackerProcessError(error, status)

  jobChanges.publish(owner)

  return normalizeJobWorkflow(data)
}
