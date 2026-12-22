import { getDB } from '@/modules/resume/adapters/indexeddb/storage/database'
import { getOfflineResumeSummaries } from '@/modules/resume/adapters/indexeddb/queries'
import supabase from '@/lib/transport/supabase/client'

import { createOverviewReader } from '@/modules/assistant/application/agent/reading/account-overview'

export const { readResumeOverview, readJobOverview } = createOverviewReader({
  async countLocal() {
    return (await getDB()).count('resumes')
  },
  readLocal: getOfflineResumeSummaries,
  async readCloud(ownerId, limit) {
    return supabase
      .from('resume_config')
      .select('resume_id,display_name,type', { count: 'exact' })
      .eq('user_id', ownerId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit)
  },
  async jobCounts(ownerId) {
    const { data, error } = await supabase.rpc('get_assistant_job_counts', {
      p_owner_id: ownerId,
    })

    if (error) throw error

    return data as { total: number; statuses: Record<string, number> }
  },
})
