import type { ApplicationStatus, InterviewSubStage } from '../../contracts/jobs'
import { collectPages } from '@/lib/transport/supabase/pagination'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { trackerLoginRequired, trackerProcessError } from '../process-error'

interface JobApplicationSummary {
  focused_at: string | null
  id: string
  status: ApplicationStatus
  updated_at: string
  company: string
  position: string
  archived: boolean
  next_action_date: string | null
  next_action: string | null
  interview_sub_stages: Pick<
    InterviewSubStage,
    'id' | 'label' | 'status' | 'start_date' | 'order' | 'is_history'
  >[]
}

export async function listJobApplicationSummaries(): Promise<
  JobApplicationSummary[]
> {
  const user = await readSessionOwner()

  if (!user) {
    throw trackerLoginRequired()
  }

  return collectPages(async (from, to) => {
    const {
      data,
      error,
      status: responseStatus,
    } = await supabase
      .from('dashboard_job_summaries')
      .select(
        'id,status,updated_at,company,position,archived,focused_at,next_action_date,next_action,interview_sub_stages',
      )
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to)

    if (error) throw trackerProcessError(error, responseStatus)

    return data.map((item) => ({
      ...item,
      archived: item.archived ?? false,
      next_action_date: item.next_action_date ?? null,
      next_action: item.next_action ?? null,
    })) as JobApplicationSummary[]
  }, 500)
}
