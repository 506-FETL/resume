import { jobChanges } from '@/modules/tracker/application/changes'
import type {
  JobApplication,
  ReopenProcessInput,
} from '@/modules/tracker/contracts/jobs'
import { normalizeJobWorkflow } from '@/modules/tracker/domain/process/workflow'
import { placementPayload } from '../../domain/process/board-order'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { trackerLoginRequired, trackerProcessError } from '../process-error'
import { TrackerProcessError } from '../../contracts/errors'
import type { TrackerRequestGuard } from '../../contracts/account'
import {
  isWorkflowWrite,
  workflowRevision,
  storedWorkflowRevision,
  type JobDeletionTarget,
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

export async function updateCompany(
  id: string,
  updates: JobFieldsPatch,
  assertUser: TrackerRequestGuard,
  current: JobApplication,
): Promise<JobApplication> {
  const user = await readSessionOwner()

  assertUser(user?.id ?? null)

  if (!user || user.id !== current.user_id || current.id !== id)
    throw trackerLoginRequired()

  const workflow = isWorkflowWrite(updates)
  const keys = Object.keys(updates) as (keyof JobFieldsPatch)[]

  const fields = [
    ...new Set([
      ...keys,
      'updated_at',
      ...('status' in updates || 'archived' in updates ? ['board_rank'] : []),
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
    : supabase.rpc('write_tracker_fields', {
        p_expected: Object.fromEntries(keys.map((key) => [key, current[key]])),
        p_job_id: id,
        p_patch: updates,
      })

  const { data, error, status } = await query
    .select(fields)
    .single<JobApplication>()

  assertUser(user.id)

  if (error) throw trackerProcessError(error, status)
  if (workflow) workflowRevision(data)

  jobChanges.publish(user.id)

  return normalizeJobWorkflow({ ...current, ...data })
}

export async function deleteCompany(
  target: JobDeletionTarget,
  assertUser: TrackerRequestGuard,
) {
  const user = await readSessionOwner()

  assertUser(user?.id ?? null)

  if (!user || user.id !== target.user_id) throw trackerLoginRequired()

  const revision = storedWorkflowRevision(target.workflow_revision)
  const unknown = '无法确认删除结果，请刷新后核对。'
  let cleanupPending = false

  try {
    const { data, error, status } = await supabase.rpc(
      'delete_confirmed_tracker_job',
      {
        p_job_id: target.id,
        p_company: target.company,
        p_position: target.position,
        p_updated_at: target.updated_at || target.created_at,
        p_workflow_revision: revision,
        p_focused_at: target.focused_at,
        p_submission_id: target.primary_submission_id ?? null,
        p_material_updated_at: target.material_updated_at ?? null,
      },
    )

    if (error) {
      if (error.code === '55P03' || error.code === '40P01')
        throw new TrackerProcessError('职位正在更新，本次未删除，请稍后重试。')
      if (
        error.message === 'job_deletion_conflict' ||
        error.message === 'workflow_revision_conflict'
      )
        throw new TrackerProcessError(
          '职位或投递记录已变化，本次未删除。请刷新后核对。',
        )

      if (status >= 400 && status < 500 && status !== 408 && status !== 499)
        throw trackerProcessError(error, status)

      throw trackerProcessError(error, status, unknown)
    }

    if (data?.id !== target.id) throw new TrackerProcessError(unknown)

    cleanupPending = data.cleanupPending === true
  } catch (cause) {
    assertUser(user.id)

    throw trackerProcessError(cause, undefined, unknown)
  }

  assertUser(user.id)
  jobChanges.publish(user.id)

  return { cleanupPending }
}

export async function reopenTrackerProcess(
  input: ReopenProcessInput,
  assertUser?: TrackerRequestGuard,
  current?: JobApplication,
) {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const command = {
    p_job_id: input.jobId,
    p_event_id: input.eventId,
    p_target: input.target,
    p_date: input.date,
    p_reason: input.reason,
  }

  if (
    input.placement &&
    (!current || current.id !== input.jobId || current.user_id !== user.id)
  )
    throw new TrackerProcessError('无法确认职位位置，请重新加载看板。')

  const query =
    input.placement && current
      ? supabase.rpc('reopen_tracker_job_at', {
          ...command,
          p_placement: {
            ...placementPayload(current, input.placement),
            expectedWorkflowRevision: input.expectedRevision,
            expectedArchived: input.expectedArchived,
          },
        })
      : supabase.rpc('reopen_tracker_process', {
          ...command,
          p_expected_revision: input.expectedRevision,
          p_expected_archived: input.expectedArchived,
        })

  const { data, error, status } = await query
    .select(
      'workflow_revision,next_action,next_action_date,status,stage_details,interview_sub_stages,activities,archived,updated_at,board_rank',
    )
    .single<
      Pick<
        JobApplication,
        | 'status'
        | 'board_rank'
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
