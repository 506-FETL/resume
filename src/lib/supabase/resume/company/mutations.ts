import { placementPayload } from '@/features/tracker/board-order'
import { notifyWorkspaceChanges } from '@/lib/workspace-changes'
import type {
  JobApplication,
  ReopenProcessInput,
  TrackerActivity,
} from '@/features/tracker/types'
import { normalizeJobWorkflow } from '@/features/tracker/workflow'
import supabase from '../../client'
import { getCurrentUser } from '../../user'
import { trackerProcessError } from '../tracker-companies'
import type { CompanyRequestGuard } from './queries'

// 创建新公司/职位
export async function createCompany(
  jobData: Omit<
    JobApplication,
    | 'id'
    | 'created_at'
    | 'updated_at'
    | 'user_id'
    | 'tracker_company_id'
    | 'focused_at'
  > & { tracker_company_id: string | null },
  assertUser?: CompanyRequestGuard,
): Promise<JobApplication> {
  const user = await getCurrentUser()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('用户未登陆')

  const { data, error } = await supabase.rpc('create_tracker_process', {
    p_job: normalizeJobWorkflow(jobData),
  })

  if (error) {
    throw trackerProcessError(error)
  }

  notifyWorkspaceChanges(user.id, 'jobs')

  return normalizeJobWorkflow(data)
}

// 更新公司/职位
export async function updateCompany(
  id: string,
  updates: Partial<Omit<JobApplication, 'id' | 'created_at' | 'user_id'>>,
  assertUser?: CompanyRequestGuard,
  current?: JobApplication,
): Promise<JobApplication> {
  const user = await getCurrentUser()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('用户未登陆')

  const fields = current
    ? [
        ...new Set([
          ...Object.keys(updates),
          ...(('status' in updates || 'archived' in updates) &&
          current.board_rank !== undefined
            ? ['board_rank']
            : []),
          'updated_at',
          ...('jd_text' in updates ? ['jd_updated_at', 'source'] : []),
          ...('stage_details' in updates ? ['status', 'activities'] : []),
          ...('interview_sub_stages' in updates ? ['status'] : []),
        ]),
      ].join(',')
    : '*'

  const query =
    'status' in updates
      ? supabase.rpc('transition_tracker_process', {
          p_job_id: id,
          p_patch: updates,
        })
      : supabase
          .from('company')
          .update(updates)
          .eq('id', id)
          .eq('user_id', user.id)

  const { data, error } = await query.select(fields).single<JobApplication>()

  if (error) throw trackerProcessError(error)

  notifyWorkspaceChanges(user.id, 'jobs')

  return normalizeJobWorkflow({ ...current, ...data })
}

// 归档/取消归档（复用 updateCompany 的落库与映射逻辑）
export async function archiveCompany(
  id: string,
  archived: boolean,
): Promise<JobApplication> {
  return updateCompany(id, { archived })
}

// 追加一条活动记录（在既有 activities 基础上 append，复用 updateCompany）
export async function addActivity(
  id: string,
  existing: TrackerActivity[],
  activity: TrackerActivity,
): Promise<JobApplication> {
  return updateCompany(id, { activities: [...existing, activity] })
}

// 删除公司/职位
export async function deleteCompany(
  id: string,
  assertUser?: CompanyRequestGuard,
) {
  const user = await getCurrentUser()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('用户未登陆')

  const { error } = await supabase
    .from('company')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) {
    throw trackerProcessError(error)
  }

  notifyWorkspaceChanges(user.id, 'jobs')
}

export async function reassignTrackerProcess(
  jobId: string,
  companyId: string,
  assertUser?: CompanyRequestGuard,
) {
  const user = await getCurrentUser()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('请先登录')

  const { data, error } = await supabase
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

  if (error) throw trackerProcessError(error)

  notifyWorkspaceChanges(user.id, 'jobs')

  return data
}

export async function reopenTrackerProcess(
  input: ReopenProcessInput,
  assertUser?: CompanyRequestGuard,
  current?: JobApplication,
) {
  const user = await getCurrentUser()

  assertUser?.(user?.id ?? null)

  if (!user) throw new Error('请先登录')

  const placement =
    input.placement && current && placementPayload(current, input.placement)

  const { data, error } = await supabase
    .rpc(placement ? 'reopen_tracker_job_at' : 'reopen_tracker_process', {
      ...(placement ? { p_placement: placement } : {}),
      p_job_id: input.jobId,
      p_event_id: input.eventId,
      p_target: input.target,
      p_date: input.date,
      p_reason: input.reason,
    })
    .select(
      'status,stage_details,interview_sub_stages,activities,archived,updated_at,board_rank',
    )
    .single<
      Pick<
        JobApplication,
        | 'status'
        | 'stage_details'
        | 'interview_sub_stages'
        | 'activities'
        | 'archived'
        | 'board_rank'
        | 'updated_at'
      >
    >()

  assertUser?.(user.id)

  if (error) throw trackerProcessError(error)

  notifyWorkspaceChanges(user.id, 'jobs')

  return normalizeJobWorkflow(data)
}
