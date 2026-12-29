import type {
  ApplicationStatus,
  InterviewSubStage,
  ReopenProcessInput,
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
  Partial<Pick<JobApplication, 'activities'>>

function stageIndex(status: ApplicationStatus): number {
  return ACTIVE_APPLICATION_STAGES.findIndex((stage) => stage === status)
}

function recordedActiveStage(value?: ApplicationStatus) {
  return ACTIVE_APPLICATION_STAGES.find((stage) => stage === value) ?? null
}

function hasStageHistory(detail: StageDetail): boolean {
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

function getRecordedOfferSourceStage(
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

  return ACTIVE_APPLICATION_STAGES.map((stage, index) => {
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
  })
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

const reopenedInterviewLabel = '恢复面试'

export function normalizeInterviewSubStages(
  status: ApplicationStatus,
  rounds: readonly InterviewSubStage[],
): InterviewSubStage[] {
  // ECMAScript 的稳定排序保证相同 order 保持原始顺序；日期不会改变当前轮次。
  const ordered = [...rounds].sort((a, b) => a.order - b.order)

  return ordered.map((round, index) => ({
    ...round,
    label:
      round.origin === 'workflow_resume' && !round.label
        ? reopenedInterviewLabel
        : round.label,
    status: round.is_history
      ? round.status
      : status === 'offer' ||
          ((status === 'interview' || status === 'rejected') &&
            index < ordered.length - 1)
        ? '已完成'
        : status === 'interview'
          ? '进行中'
          : status === 'rejected'
            ? '已拒绝'
            : '待处理',
  }))
}

export function normalizeJobWorkflow<T extends JobWorkflow>(job: T): T {
  const currentIndex = stageIndex(job.status)
  const endedAt = getEndedApplicationStage(job)
  const endIndex = endedAt === null ? -1 : stageIndex(endedAt)
  const stages: ApplicationStatus[] = [...ACTIVE_APPLICATION_STAGES, 'offer']

  if (job.stage_details.some((detail) => detail.stage === 'rejected'))
    stages.push('rejected')

  const stageDetails = stages.map((stage): StageDetail => {
    const existing = job.stage_details.find((detail) => detail.stage === stage)

    const detail: StageDetail = existing
      ? { ...existing }
      : { stage, status: '待处理', start_date: null, notes: '' }

    const index = stageIndex(stage)

    if (index >= 0) {
      if (job.status === 'rejected' && stage === endedAt)
        detail.status = '已拒绝'
      else if (index === currentIndex) detail.status = '进行中'
      else if (
        job.status === 'rejected' &&
        endIndex < 0 &&
        existing?.status === '已完成'
      )
        detail.status = '已完成'
      else if (
        (job.status === 'offer' ||
          index < currentIndex ||
          (endIndex >= 0 && index < endIndex)) &&
        existing &&
        hasStageHistory(existing)
      )
        detail.status = '已完成'
      else detail.status = '待处理'
    } else {
      detail.status =
        stage === job.status
          ? stage === 'offer'
            ? '已完成'
            : '已拒绝'
          : '待处理'
    }

    return detail
  })

  return {
    ...job,
    stage_details: stageDetails,
    interview_sub_stages: normalizeInterviewSubStages(
      job.status,
      job.interview_sub_stages,
    ),
  }
}

export type JobTransition =
  | { kind: 'reopen'; target: ReopenProcessInput['target'] }
  | { kind: 'record-submission' }
  | { kind: 'change' }

// 结束后恢复必须选择日期，说明可选。未留档时，只有投递事务可以把状态推进到已投递。
export function decideJobTransition(
  job: Pick<JobApplication, 'status' | 'has_submission'>,
  target: ApplicationStatus,
): JobTransition {
  if (
    job.status === 'rejected' &&
    target !== 'saved' &&
    !isTerminalStatus(target)
  )
    return {
      kind: 'reopen',
      target: target === 'applied' ? 'interview' : target,
    }
  if (target === 'applied' && !job.has_submission)
    return { kind: 'record-submission' }

  return { kind: 'change' }
}

export function startJobWorkflow(requested: ApplicationStatus) {
  const needsSubmission =
    decideJobTransition({ status: 'saved' }, requested).kind ===
    'record-submission'

  const status = needsSubmission ? 'saved' : requested

  const initial: StageDetail = {
    stage: status,
    status: '待处理',
    start_date: null,
    notes: '',
    ...(isTerminalStatus(status) ? { source_stage: null } : {}),
  }

  return {
    needsSubmission,
    workflow: normalizeJobWorkflow({
      status,
      stage_details: [initial],
      interview_sub_stages: [],
      activities: [],
    }),
  }
}

export function transitionJobWorkflow<T extends JobWorkflow>(
  job: T,
  target: ApplicationStatus,
  date: string,
  createRoundId: () => string,
): T {
  const normalized = normalizeJobWorkflow(job)

  if (job.status === target) return normalized

  const source =
    stageIndex(job.status) >= 0
      ? job.status
      : job.status === 'rejected'
        ? getEndedApplicationStage(normalized)
        : getRecordedOfferSourceStage(normalized)

  // 进入终态不填前序日期；跨过未记录阶段也不创造其完成经历。
  const stageDetails = normalized.stage_details.map((detail): StageDetail => {
    if (isTerminalStatus(target) && detail.stage === target)
      return {
        ...detail,
        source_stage: source as ActiveApplicationStage | null,
        start_date:
          target === 'offer'
            ? detail.start_date || date || null
            : detail.start_date,
      }
    if (target === 'rejected' && detail.stage === source)
      return { ...detail, status: '已拒绝' }
    if (detail.stage === target)
      return { ...detail, start_date: detail.start_date || date || null }
    if (
      detail.stage === source &&
      (target === 'offer' || stageIndex(target) > stageIndex(detail.stage))
    )
      return { ...detail, status: '已完成' }

    return detail
  })

  if (
    target === 'rejected' &&
    !stageDetails.some((detail) => detail.stage === 'rejected')
  )
    stageDetails.push({
      stage: 'rejected',
      status: '已拒绝',
      start_date: null,
      notes: '',
      source_stage: source as ActiveApplicationStage | null,
    })

  const rounds = [...normalized.interview_sub_stages]

  if (
    target === 'interview' &&
    rounds.length > 0 &&
    rounds.every((round) => round.is_history)
  ) {
    rounds.push({
      id: createRoundId(),
      label: reopenedInterviewLabel,
      status: '进行中',
      start_date: date,
      notes: '',
      order: Math.max(...rounds.map((round) => round.order)) + 1,
    })
  }

  return normalizeJobWorkflow({
    ...normalized,
    status: target,
    stage_details: stageDetails,
    interview_sub_stages: rounds,
  })
}

// 删除来源岗位会自动清空转岗的来源并改变其修订。同一批次先删除转岗，再处理其来源。
export function jobDeletionBatches(jobs: JobApplication[]) {
  let pending = jobs
  const batches: JobApplication[][] = []

  while (pending.length) {
    const sources = new Set(pending.map((job) => job.referred_from_job_id))
    const ready = pending.filter((job) => !sources.has(job.id))

    if (!ready.length) throw new Error('转岗来源互相引用，请先核对岗位。')

    batches.push(ready)
    pending = pending.filter((job) => sources.has(job.id))
  }

  return batches
}
