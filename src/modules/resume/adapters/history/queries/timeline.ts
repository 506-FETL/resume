import { z } from 'zod'
import supabase from '@/lib/transport/supabase/client'
import type {
  HistoryTimelineFilter,
  HistoryVersionPage,
} from '../../../contracts/history-list'

const pending = z.array(
  z.object({
    operation_id: z.uuid(),
    target_no: z.number().int().positive(),
    restored_id: z.number().int().positive(),
    still_current: z.boolean(),
    version_exists: z.boolean(),
  }),
)

export type PendingRestores = z.infer<typeof pending> | null

export async function listHistoryVersionPage(
  resumeId: string,
  filter: HistoryTimelineFilter,
  page: number,
) {
  const { data, error } = await supabase.rpc('list_history_version_page', {
    p_resume_id: resumeId,
    p_keyword: filter.keyword.trim(),
    p_source: filter.source,
    p_milestone_only: filter.milestoneOnly,
    p_oldest_first: filter.sort === 'oldest',
    p_page: page,
  })

  if (error) throw error

  const parsed = pending.safeParse(data?.pending)

  return {
    ...(data as HistoryVersionPage),
    pending: parsed.success ? parsed.data : null,
  }
}
