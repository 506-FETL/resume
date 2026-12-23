import type { JobOptionSummary } from '../../contracts/reads'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { trackerProcessError } from '../process-error'

export async function listJobOptionPage(
  owner: string,
  offset: number,
  limit: number,
): Promise<JobOptionSummary[]> {
  const { data, error } = await supabase
    .from('company')
    .select('id,company,position')
    .eq('user_id', owner)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) throw error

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
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  const { data, error } = await supabase
    .from('company')
    .select('id,company,position')
    .eq('user_id', user.id)
    .eq('id', jobId)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(0, 0)

  if (error) throw trackerProcessError(error)

  return data ?? []
}
