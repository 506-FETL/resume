import { jobChanges } from '@/modules/tracker/application/changes'
import type {
  JobApplication,
  ReopenProcessInput,
} from '@/modules/tracker/contracts/jobs'
import { normalizeJobWorkflow } from '@/modules/tracker/domain/process/workflow'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { trackerLoginRequired, trackerProcessError } from '../process-error'
import type { TrackerRequestGuard } from '../../contracts/account'
import {
  isWorkflowWrite,
  workflowRevision,
  type CreateJobInput,
  type JobFieldsPatch,
} from '../../contracts/commands'

// 创建新公司/职位
export async function createCompany(
  jobData: CreateJobInput,
  assertUser?: TrackerRequestGuard,
): Promise<JobApplication> {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const { data, error, status } = await supabase.rpc('create_tracker_process', {
    p_job: normalizeJobWorkflow(jobData),
  })

  if (error) {
    throw trackerProcessError(error, status)
  }

  assertUser?.(user.id)
  workflowRevision(data)
  jobChanges.publish(user.id)

  return normalizeJobWorkflow(data)
}

// 更新公司/职位
export async function updateCompany(
  id: string,
  updates: JobFieldsPatch,
  assertUser?: TrackerRequestGuard,
  current?: JobApplication,
): Promise<JobApplication> {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const workflow = isWorkflowWrite(updates)

  const fields = current
    ? [
        ...new Set([
          ...Object.keys(updates),
          'updated_at',
          ...(workflow ? ['workflow_revision'] : []),
          ...('jd_text' in updates ? ['jd_updated_at', 'source'] : []),
          ...('stage_details' in updates ? ['status', 'activities'] : []),
          ...('interview_sub_stages' in updates ? ['status'] : []),
        ]),
      ].join(',')
    : '*'

  const query = workflow
    ? supabase.rpc('write_tracker_workflow', {
        p_expected_revision: workflowRevision(current),
        p_job_id: id,
        p_patch: updates,
      })
    : supabase
        .from('company')
        .update(updates)
        .eq('id', id)
        .eq('user_id', user.id)

  const { data, error, status } = await query
    .select(fields)
    .single<JobApplication>()

  if (error) throw trackerProcessError(error, status)

  assertUser?.(user.id)

  if (workflow) workflowRevision(data)

  jobChanges.publish(user.id)

  return normalizeJobWorkflow({ ...current, ...data })
}

// 归档/取消归档（复用 updateCompany 的落库与映射逻辑）
export async function archiveCompany(
  id: string,
  archived: boolean,
): Promise<JobApplication> {
  return updateCompany(id, { archived })
}

// 删除公司/职位
export async function deleteCompany(
  id: string,
  assertUser?: TrackerRequestGuard,
) {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const { error, status } = await supabase
    .from('company')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) {
    throw trackerProcessError(error, status)
  }

  jobChanges.publish(user.id)
}

export async function reassignTrackerProcess(
  jobId: string,
  companyId: string,
  assertUser?: TrackerRequestGuard,
) {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const { data, error, status } = await supabase
    .rpc('reassign_tracker_process', {
      p_job_id: jobId,
      p_company_id: companyId,
    })
    .select('tracker_company_id,company,company_logo,updated_at')
    .single<
      Pick<
        JobApplication,
        'tracker_company_id' | 'company' | 'company_logo' | 'updated_at'
      >
    >()

  assertUser?.(user.id)

  if (error) throw trackerProcessError(error, status)

  jobChanges.publish(user.id)

  return data
}

export async function reopenTrackerProcess(
  input: ReopenProcessInput,
  assertUser?: TrackerRequestGuard,
) {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const { data, error, status } = await supabase
    .rpc('reopen_tracker_process', {
      p_job_id: input.jobId,
      p_event_id: input.eventId,
      p_expected_revision: input.expectedRevision,
      p_expected_archived: input.expectedArchived,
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

  assertUser?.(user.id)

  if (error) throw trackerProcessError(error, status)

  workflowRevision(data)
  jobChanges.publish(user.id)

  return normalizeJobWorkflow(data)
}
