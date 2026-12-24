import supabase from '@/lib/transport/supabase/client'
import { RESUME_LIBRARY_PAGE_SIZE } from '../../../contracts/catalog'

export async function listRelationOptions(
  ownerId: string,
  offset: number,
  signal: AbortSignal,
) {
  const { data, count, error } = await supabase
    .from('resume_config')
    .select('resume_id,display_name', { count: 'exact' })
    .eq('user_id', ownerId)
    .order('updated_at', { ascending: false, nullsFirst: false })
    .order('resume_id', { ascending: false })
    .range(offset, offset + RESUME_LIBRARY_PAGE_SIZE - 1)
    .abortSignal(signal)
    .retry(false)

  if (error) return { data: null, count: null, error: { code: error.code } }

  return { data, count, error: null }
}
