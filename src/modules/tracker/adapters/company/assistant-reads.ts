import type {
  AssistantJobOverview,
  AssistantJobSummary,
} from '../../contracts/reads'
import { collectPages } from '@/lib/transport/supabase/pagination'
import supabase from '@/lib/transport/supabase/client'
import { trackerOwner } from '../owner'
import { trackerProcessError } from '../process-error'

export async function listAssistantJobs(): Promise<AssistantJobSummary[]> {
  const owner = trackerOwner()

  return collectPages(async (from, to) => {
    const {
      data,
      error,
      status: responseStatus,
    } = await supabase
      .from('company')
      .select('id,company,position,status,location,salary,next_action,archived')
      .eq('user_id', owner)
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
  const owner = trackerOwner()

  const fetchPage = async (from: number, to: number) => {
    const {
      data,
      error,
      status: responseStatus,
    } = await supabase
      .from('company')
      .select('id,company,position,status')
      .eq('user_id', owner)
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

export async function getCompanySummaryById(id: string) {
  const owner = trackerOwner()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('tracker_job_cards')
    .select('id,user_id,tracker_company_id,status,company,position,location')
    .eq('user_id', owner)
    .eq('id', id)
    .maybeSingle()

  if (error) throw trackerProcessError(error, responseStatus)

  return data
}
