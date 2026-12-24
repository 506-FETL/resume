import {
  suggestedStage,
  isTerminalStatus,
} from '@/modules/tracker/domain/process/status'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import { TRACKER_NEXT_ACTION_LABELS } from '../const'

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
