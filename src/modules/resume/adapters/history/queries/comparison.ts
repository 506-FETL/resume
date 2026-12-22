import supabase from '@/lib/transport/supabase/client'
import type { ResumeHistoryVersionListItem } from '../../../contracts/history'

export type ComparisonVersion = Pick<
  ResumeHistoryVersionListItem,
  'id' | 'version_no' | 'created_at'
>

function comparisonVersions(owner: string, resumeId: string) {
  return supabase
    .from('resume_config_versions')
    .select('id,version_no,created_at')
    .eq('user_id', owner)
    .eq('resume_id', resumeId)
    .eq('status', 'frozen')
}

export function readComparisonNeighbor(
  owner: string,
  resumeId: string,
  versionNo: number,
  direction: 'earlier' | 'later',
) {
  const query = comparisonVersions(owner, resumeId)
  const later = direction === 'later'

  return (
    later
      ? query.gt('version_no', versionNo)
      : query.lt('version_no', versionNo)
  )
    .order('version_no', { ascending: later })
    .limit(1)
    .maybeSingle<ComparisonVersion>()
}

export async function listComparisonVersions(
  owner: string,
  resumeId: string,
  offset: number,
  limit: number,
): Promise<ComparisonVersion[]> {
  const { data, error } = await comparisonVersions(owner, resumeId)
    .order('version_no', { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) throw error

  return data
}
