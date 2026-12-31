import type { JobOptionSummary } from '../contracts/reads'
import supabase from '@/lib/transport/supabase/client'
import { trackerOwner } from './owner'
import { trackerProcessError } from './process-error'

export async function listJobOptionPage(
  owner: string,
  offset: number,
  limit: number,
): Promise<JobOptionSummary[]> {
  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('company')
    .select('id,company,position')
    .eq('user_id', owner)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) throw trackerProcessError(error, responseStatus)

  return data
}

export async function readReferralPosition(
  owner: string,
  referralId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('company')
    .select('position')
    .eq('id', referralId)
    .eq('user_id', owner)
    .maybeSingle()

  return data?.position ?? null
}

export async function listJobOptions(
  jobId: string,
): Promise<JobOptionSummary[]> {
  const owner = trackerOwner()

  const {
    data,
    error,
    status: responseStatus,
  } = await supabase
    .from('company')
    .select('id,company,position')
    .eq('user_id', owner)
    .eq('id', jobId)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(0, 0)

  if (error) throw trackerProcessError(error, responseStatus)

  return data ?? []
}
