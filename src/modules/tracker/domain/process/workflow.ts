import type {
  ApplicationStatus,
  InterviewSubStage,
  ReopenProcessInput,
  JobApplication,
  StageDetail,
} from '../../contracts/jobs'
import { ACTIVE_APPLICATION_STAGES, isTerminalStatus } from './status'
import {
  getEndedApplicationStage,
  getRecordedOfferSourceStage,
  hasStageHistory,
  stageIndex,
  type ActiveApplicationStage,
  type JobWorkflow,
} from './stage-progress'

export {
  getApplicationStageProgress,
  getEndedApplicationStage,
  hasRecordedStageHistory,
  type ActiveApplicationStage,
  type ApplicationStageProgress,
  type JobWorkflow,
} from './stage-progress'

export function normalizeInterviewSubStages(
  status: ApplicationStatus,
  rounds: readonly InterviewSubStage[],
): InterviewSubStage[] {
  // ECMAScript 的稳定排序保证相同 order 保持原始顺序；日期不会改变当前轮次。
  const ordered = [...rounds].sort((a, b) => a.order - b.order)

  return ordered.map((round, index) => ({
    ...round,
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
      label: '恢复面试',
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
