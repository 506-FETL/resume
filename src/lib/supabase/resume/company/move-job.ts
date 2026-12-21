import type { JobApplication } from '@/features/tracker/types'
import { notifyWorkspaceChanges } from '@/lib/workspace-changes'
import {
  type BoardPlacement,
  placementPayload,
} from '@/features/tracker/board-order'
import { trackerProcessError } from '../tracker-companies'
import supabase from '../../client'
import { getCurrentUser } from '../../user'
import type { CompanyRequestGuard } from './queries'

export async function moveTrackerJob(
  job: JobApplication,
  placement: BoardPlacement,
  changes: Partial<JobApplication>,
  assertUser: CompanyRequestGuard,
) {
  const user = await getCurrentUser()

  assertUser(user?.id ?? null)

  const workflow = { ...changes }

  delete workflow.board_rank

  const fields = [
    ...new Set([...Object.keys(changes), 'updated_at', 'board_rank']),
  ]

  const { data, error } = await supabase
    .rpc('move_tracker_job', {
      p_job_id: job.id,
      p_target: changes.status ?? job.status,
      p_placement: placementPayload(job, placement),
      p_patch: changes.status ? workflow : null,
    })
    .select(fields.join(','))
    .single<JobApplication>()

  assertUser(user?.id ?? null)

  if (error) throw trackerProcessError(error)

  if (user && changes.status) notifyWorkspaceChanges(user.id, 'jobs')

  return data
}
