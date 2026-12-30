import { storedWorkflowRevision } from '../../contracts/commands'
import type { FollowUpPeriod } from '../../contracts/follow-up'
import type { ApplicationStatus, JobApplication } from '../../contracts/jobs'
import type {
  JobCard,
  TrackerCounts,
  TrackerCursor,
  TrackerFilters,
} from '../../contracts/reads'
import supabase from '@/lib/transport/supabase/client'
import { trackerProcessError } from '../process-error'

export async function getTrackerJobPage(
  archived: boolean,
  board: boolean,
  size: number,
  status?: ApplicationStatus,
  cursor?: TrackerCursor,
  filters: TrackerFilters = {},
): Promise<JobCard[]> {
  const {
    data,
    error,
    status: responseStatus,
  } = await supabase.rpc('get_tracker_job_page', {
    p_filters: {
      ...filters,
      ...(board && cursor?.rank ? { cursorRank: cursor.rank } : {}),
      ...(cursor && filters.sortBy
        ? { cursorCreated: cursor.created, cursorStatus: cursor.status }
        : {}),
    },
    p_archived: archived,
    p_board: board,
    p_status: status ?? null,
    p_limit: size + 1,
    p_cursor_time: cursor?.time ?? null,
    p_cursor_id: cursor?.id ?? null,
  })

  if (error) throw trackerProcessError(error, responseStatus)

  return data.map(
    (
      row: Omit<
        JobApplication,
        'activities' | 'stage_details' | 'interview_sub_stages'
      >,
    ): JobCard => ({
      ...row,
      workflow_revision: storedWorkflowRevision(row.workflow_revision),
      workflowLoaded: false,
      stage_details: [],
      interview_sub_stages: [],
      activities: [],
    }),
  )
}

export async function getTrackerJobCounts(
  filters: TrackerFilters,
  includeHistory: boolean,
  period: FollowUpPeriod,
): Promise<TrackerCounts> {
  const {
    data,
    error,
    status: responseStatus,
  } = await supabase.rpc('get_tracker_job_counts', {
    p_filters: { ...filters, includeHistory },
    p_today: period.today,
    p_stale_before: period.staleBefore,
  })

  if (error) throw trackerProcessError(error, responseStatus)

  return data
}
