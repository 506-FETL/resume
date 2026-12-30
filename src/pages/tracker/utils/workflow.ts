import {
  suggestedStage,
  isTerminalStatus,
} from '@/modules/tracker/domain/process/status'
import { decideJobTransition } from '@/modules/tracker/domain/process/workflow'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import { TRACKER_NEXT_ACTION_LABELS } from '../const'

export function boardSubmissionWarning(
  job: Pick<JobApplication, 'status' | 'has_submission'>,
  target: ApplicationStatus,
) {
  if (
    job.status === target ||
    decideJobTransition(job, target).kind !== 'record-submission'
  )
    return null

  return '只记录投递，之后不能补传简历原件'
}

export interface TrackerNextAction {
  label: string
  targetStatus: ApplicationStatus | null
  emphasize: 'primary' | 'neutral'
}

export function getTrackerNextAction(job: JobApplication): TrackerNextAction {
  return {
    label: TRACKER_NEXT_ACTION_LABELS[job.status] ?? '查看详情',
    targetStatus: suggestedStage(job.status),
    emphasize: isTerminalStatus(job.status) ? 'neutral' : 'primary',
  }
}
