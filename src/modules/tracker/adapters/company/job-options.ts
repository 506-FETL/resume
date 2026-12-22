import supabase from '@/lib/transport/supabase/client'

export async function listJobOptionPage(
  owner: string,
  offset: number,
  limit: number,
) {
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

export function readReferralPosition(owner: string, referralId: string) {
  return supabase
    .from('company')
    .select('position')
    .eq('id', referralId)
    .eq('user_id', owner)
    .maybeSingle()
}
