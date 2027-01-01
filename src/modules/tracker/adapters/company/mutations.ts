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
  id: string,
): Promise<JobApplication> {
  const owner = trackerOwner()

  const { data, error, status } = await supabase.rpc('create_tracker_process', {
    p_job: { ...normalizeJobWorkflow(jobData), id },
  })

  if (error) throw trackerProcessError(error, status)
  if (data?.id !== id || data.user_id !== owner)
    throw new TrackerProcessError('未能确认新增岗位，请刷新后核对。')

  jobChanges.publish(owner)

  return normalizeJobWorkflow(data)
}

export async function updateCompany(
  id: string,
  updates: JobFieldsPatch,
  current: JobApplication,
): Promise<JobFieldsPatch> {
  const owner = trackerOwner()

  if (owner !== current.user_id || current.id !== id)
    throw trackerLoginRequired()

  const patch = Object.fromEntries(
    Object.entries(updates).filter(([, value]) => value !== undefined),
  ) as JobFieldsPatch

  const keys = Object.keys(patch) as (keyof JobFieldsPatch)[]

  if (!keys.length) return {}

  const workflow = isWorkflowWrite(patch)
  const focusOnly = keys.length === 1 && 'focused_at' in patch

  const fields = [
    ...new Set([
      ...keys,
      ...(focusOnly ? [] : ['updated_at']),
      ...(workflow ? ['workflow_revision'] : []),
      ...('tracker_company_id' in patch ? ['company', 'company_logo'] : []),
      ...('jd_text' in patch ? ['jd_updated_at', 'source'] : []),
    ]),
  ].join(',')

  const query = workflow
    ? supabase.rpc('write_tracker_workflow', {
        p_expected_revision: workflowRevision(current),
        p_job_id: id,
        p_patch: patch,
      })
    : supabase.from('company').update(patch).eq('id', id).eq('user_id', owner)

  if (!workflow) {
    // PostgREST 把过滤条件写进 URL，联系人和长文本只传修订时间。
    const checks = new Set(
      keys.map((key) => {
        if (key === 'contacts' || key === 'job_url' || key === 'next_action')
          return 'updated_at'

        return key === 'jd_text' ? 'jd_updated_at' : key
      }),
    )

    for (const key of checks) {
      const before =
        key === 'archived' ? (current.archived ?? false) : current[key]

      if (before == null) query.is(key, null)
      else query.eq(key, before)
    }
  }

  const { data, error, status } = await query
    .select(fields)
    .single<JobFieldsPatch>()

  if (error?.code === 'PGRST116')
    throw new TrackerProcessError('岗位信息已变化或已删除，请刷新后重试。')
  if (error) throw trackerProcessError(error, status)
  if (!data || (focusOnly ? !('focused_at' in data) : !data.updated_at))
    throw new TrackerProcessError('未能确认岗位修改，请刷新后核对。')

  jobChanges.publish(owner)

  return data
}

export async function deleteCompany(ids: string[]) {
  await invokeSubmission({ action: 'delete-jobs', ids })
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
