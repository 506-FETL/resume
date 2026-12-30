import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { jobChanges } from '../../application/changes'
import type { TrackerRequestGuard } from '../../contracts/account'
import { workflowRevision, type JobFieldsPatch } from '../../contracts/commands'
import type { BoardPlacement, JobApplication } from '../../contracts/jobs'
import { placementPayload } from '../../domain/process/board-order'
import { normalizeJobWorkflow } from '../../domain/process/workflow'
import { trackerLoginRequired, trackerProcessError } from '../process-error'

export async function moveTrackerJob(
  job: JobApplication,
  placement: BoardPlacement,
  changes: JobFieldsPatch,
  assertUser: TrackerRequestGuard,
): Promise<JobApplication> {
  const user = await readSessionOwner()

  assertUser(user?.id ?? null)

  if (!user || user.id !== job.user_id) throw trackerLoginRequired()

  const workflow = { ...changes }

  delete workflow.board_rank

  // 同列只移动卡片，不要求读流程正文，也不让摘要修订替换现有流程。
  if (changes.status) workflowRevision(job)

  const fields = [
    ...new Set([
      ...Object.keys(changes),
      'updated_at',
      'board_rank',
      ...(changes.status ? ['workflow_revision'] : []),
    ]),
  ]

  const { data, error, status } = await supabase
    .rpc('move_tracker_job', {
      p_job_id: job.id,
      p_target: changes.status ?? job.status,
      p_placement: placementPayload(job, placement),
      p_patch: changes.status ? workflow : null,
    })
    .select(fields.join(','))
    .single<JobApplication>()

  assertUser(user.id)

  if (error) throw trackerProcessError(error, status)
  if (!changes.status) return { ...job, ...data }

  workflowRevision(data)
  jobChanges.publish(user.id)

  return normalizeJobWorkflow({ ...job, ...data })
}
