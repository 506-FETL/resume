import supabase from '@/lib/transport/supabase/client'
import { createOverviewReader } from '@/modules/assistant/application/agent/reading/account-overview'

type ResumeOverview = Pick<
  Parameters<typeof createOverviewReader>[0],
  'countLocal' | 'readLocal' | 'readCloud'
>

export function bindAccountOverview(resumes: ResumeOverview) {
  return createOverviewReader({
    ...resumes,
    async jobCounts(ownerId) {
      const { data, error } = await supabase.rpc('get_assistant_job_counts', {
        p_owner_id: ownerId,
      })

      if (error) throw error
      if (!Number.isInteger(data?.total) || !data.statuses)
        throw new Error('未能读取求职统计')

      return data
    },
  })
}
