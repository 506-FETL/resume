import type { JobApplication } from '../../contracts/jobs'
import type {
  AssistantJobOverview,
  AssistantJobSummary,
} from '../../contracts/reads'
import { normalizeJobWorkflow } from '../../domain/process/workflow'
import type { TrackerRequestGuard } from '../../contracts/account'
import { collectPages } from '@/lib/transport/supabase/pagination'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { trackerLoginRequired, trackerProcessError } from '../process-error'

export async function listAssistantJobs(
  assertUser?: TrackerRequestGuard,
): Promise<AssistantJobSummary[]> {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  return collectPages(async (from, to) => {
    const {
      data,
      error,
      status: responseStatus,
    } = await supabase
      .from('company')
      .select('id,company,position,status,location,salary,next_action,archived')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error) throw trackerProcessError(error, responseStatus)

    return data ?? []
  })
}

export async function listAssistantJobOverviews(
  limit?: number,
  offset = 0,
): Promise<AssistantJobOverview[]> {
  const user = await readSessionOwner()

  if (!user) throw trackerLoginRequired()

  const fetchPage = async (from: number, to: number) => {
    const {
      data,
      error,
      status: responseStatus,
    } = await supabase
      .from('company')
      .select('id,company,position,status')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error) throw trackerProcessError(error, responseStatus)

    return data ?? []
  }

  return limit === undefined
    ? collectPages(fetchPage)
    : fetchPage(offset, offset + limit - 1)
}

export async function getCompanyById(
  id: string,
  assertUser?: TrackerRequestGuard,
): Promise<JobApplication | null> {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('company')
    .select('*,job_submissions(is_primary)')
    .eq('user_id', user.id)
    .eq('id', id)
    .maybeSingle()

  if (error) throw trackerProcessError(error, responseStatus)
  if (!data) return null

  const { job_submissions, ...row } = data

  return normalizeJobWorkflow({
    ...row,
    has_submission: job_submissions.some(
      (record: { is_primary: boolean }) => record.is_primary,
    ),
    unresolved_submissions:
      job_submissions.length > 0 &&
      !job_submissions.some(
        (record: { is_primary: boolean }) => record.is_primary,
      ),
  } as JobApplication)
}

export async function getCompanySummaryById(
  id: string,
  assertUser?: TrackerRequestGuard,
) {
  const user = await readSessionOwner()

  assertUser?.(user?.id ?? null)

  if (!user) throw trackerLoginRequired()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('tracker_job_cards')
    .select(
      'id,user_id,created_at,updated_at,workflow_revision,focused_at,company,position,location,primary_submission_id,material_updated_at',
    )
    .eq('user_id', user.id)
    .eq('id', id)
    .maybeSingle()

  if (error) throw trackerProcessError(error, responseStatus)

  return data
}
