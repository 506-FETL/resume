import type {
  ApplicationStatus,
  JobApplication,
  StageDetail,
} from '../../contracts/jobs'
import {
  ACTIVE_APPLICATION_STAGES,
  isTerminalStatus,
  STATUS_LABELS,
} from './status'

export type ActiveApplicationStage = (typeof ACTIVE_APPLICATION_STAGES)[number]

export type JobWorkflow = Pick<
  JobApplication,
  'status' | 'stage_details' | 'interview_sub_stages'
> &
  Partial<Pick<JobApplication, 'activities' | 'has_submission'>>

export function stageIndex(status: ApplicationStatus): number {
  return ACTIVE_APPLICATION_STAGES.findIndex((stage) => stage === status)
}

function recordedActiveStage(value?: ApplicationStatus) {
  return ACTIVE_APPLICATION_STAGES.find((stage) => stage === value) ?? null
}

export function hasStageHistory(detail: StageDetail): boolean {
  return (
    detail.status === '已完成' ||
    detail.status === '进行中' ||
    Boolean(detail.start_date)
  )
}

function getLastActiveActivityStage(
  job: JobWorkflow,
): ActiveApplicationStage | null {
  for (const activity of [...(job.activities ?? [])].reverse()) {
    if (activity.type === 'workflow_resume') {
      const target = recordedActiveStage(activity.resume_details?.target)

      if (target) return target
    }
    if (activity.type !== 'status_change') continue

    if ('from_stage' in activity || 'to_stage' in activity) {
      const stage =
        recordedActiveStage(activity.to_stage) ??
        recordedActiveStage(activity.from_stage)

      if (stage) return stage

      continue
    }

    for (const stage of ACTIVE_APPLICATION_STAGES) {
      const label = STATUS_LABELS[stage]

      if (
        activity.note === `结束于：${label}` ||
        activity.note === `录用于：${label}` ||
        activity.label.endsWith(`「${label}」`)
      )
        return stage
    }
  }

  return null
}

export function getRecordedOfferSourceStage(
  job: JobWorkflow,
): ActiveApplicationStage | null {
  const terminal = job.stage_details.find((detail) => detail.stage === 'offer')

  if (terminal?.source_stage !== undefined) return terminal.source_stage

  const latest = [...(job.activities ?? [])]
    .reverse()
    .find((activity) => activity.type === 'status_change')

  if (latest && ('from_stage' in latest || 'to_stage' in latest))
    return latest.to_stage === 'offer'
      ? recordedActiveStage(latest.from_stage)
      : null

  if (!latest?.label.endsWith(`「${STATUS_LABELS.offer}」`)) return null

  return (
    ACTIVE_APPLICATION_STAGES.find(
      (stage) => latest.note === `录用于：${STATUS_LABELS[stage]}`,
    ) ?? null
  )
}

// 结束来源只能取自明确的结束标记、真实状态活动或仍保留的当前阶段。
// 旧代码可能将所有节点标红；这种情况下不能把最末节点当成结束来源。
export function getEndedApplicationStage(
  job: JobWorkflow,
): ActiveApplicationStage | null {
  if (job.status !== 'rejected') return null

  const terminal = job.stage_details.find(
    (detail) => detail.stage === 'rejected',
  )

  if (terminal?.source_stage !== undefined) return terminal.source_stage

  const ended = job.stage_details.filter(
    (detail) => stageIndex(detail.stage) >= 0 && detail.status === '已拒绝',
  )

  if (ended.length === 1) return ended[0].stage as ActiveApplicationStage

  const activityStage = getLastActiveActivityStage(job)

  if (activityStage) return activityStage

  const current = job.stage_details.filter(
    (detail) => stageIndex(detail.stage) >= 0 && detail.status === '进行中',
  )

  return current.length === 1
    ? (current[0].stage as ActiveApplicationStage)
    : null
}

export type ApplicationStageProgress =
  | 'active'
  | 'completed'
  | 'skipped'
  | 'inactive'

export function getApplicationStageProgress(
  job: JobWorkflow,
): ApplicationStageProgress[] {
  const terminal = isTerminalStatus(job.status)

  const source =
    job.status === 'rejected'
      ? getEndedApplicationStage(job)
      : job.status === 'offer'
        ? getRecordedOfferSourceStage(job)
        : null

  const currentIndex = stageIndex(job.status)

  const progress = ACTIVE_APPLICATION_STAGES.map<ApplicationStageProgress>(
    (stage, index) => {
      const detail = job.stage_details.find((entry) => entry.stage === stage)

      if (stage === job.status) return 'active'
      if (
        detail?.status === '已完成' ||
        stage === source ||
        ((terminal || index < currentIndex) &&
          hasRecordedStageHistory(job, stage))
      )
        return 'completed'
      if (terminal || index < currentIndex) return 'skipped'

      return 'inactive'
    },
  )

  // 后续流程能说明已投递，但不能据此补写投递日期或其他环节。
  const applied = stageIndex('applied')

  if (
    progress[applied] === 'skipped' &&
    (job.has_submission ||
      job.status === 'offer' ||
      job.stage_details.some(
        (detail) => detail.stage === 'offer' && detail.start_date,
      ) ||
      progress
        .slice(applied + 1)
        .some((state) => state === 'active' || state === 'completed'))
  )
    progress[applied] = 'completed'

  return progress
}

export function hasRecordedStageHistory(
  job: JobWorkflow,
  stage: ApplicationStatus,
): boolean {
  if (
    job.stage_details.some(
      (entry) => entry.stage === stage && hasStageHistory(entry),
    )
  )
    return true

  const label = STATUS_LABELS[stage]

  // 回退会重置阶段状态；只恢复明确到达过的节点，不补齐跳过的阶段。
  return (job.activities ?? []).some((activity) => {
    if (activity.type === 'workflow_resume')
      return (
        activity.resume_details?.target === stage ||
        activity.resume_details?.source_stage === stage
      )

    if (activity.type !== 'status_change') return false
    if ('from_stage' in activity || 'to_stage' in activity)
      return activity.from_stage === stage || activity.to_stage === stage

    // 仅旧记录缺少前后态，需要从当时的展示文案识别。
    return (
      activity.label === `推进到「${label}」` ||
      activity.label === `回退到「${label}」` ||
      activity.note === `结束于：${label}` ||
      activity.note === `录用于：${label}`
    )
  })
}
