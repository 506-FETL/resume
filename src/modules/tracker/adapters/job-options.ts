import type { JobOptionSummary } from '../contracts/reads'
import supabase from '@/lib/transport/supabase/client'
import { trackerOwner } from './owner'
import { trackerProcessError, trackerRows } from './process-error'

export async function listJobOptionPage(
  owner: string,
  offset: number,
  limit: number,
): Promise<JobOptionSummary[]> {
  const response = await supabase
    .from('company')
    .select('id,company,position')
    .eq('user_id', owner)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1)

  return trackerRows(response)
}

export async function readReferralPosition(
  owner: string,
  referralId: string,
): Promise<string | null> {
  const { data, error, status } = await supabase
    .from('company')
    .select('position')
    .eq('id', referralId)
    .eq('user_id', owner)
    .maybeSingle()

  if (error) throw trackerProcessError(error, status)

  return data?.position ?? null
}

export async function listJobOptions(
  jobId: string,
): Promise<JobOptionSummary[]> {
  const owner = trackerOwner()

  const response = await supabase
    .from('company')
    .select('id,company,position')
    .eq('user_id', owner)
    .eq('id', jobId)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(0, 0)

  return trackerRows(response)
}
