import { trackerBusinessDate } from '@/modules/tracker/domain/process/business-date'
import type {
  ApplicationStatus,
  JobApplication,
  StageDetail,
} from '@/modules/tracker/contracts/jobs'
import { APPLICATION_STATUS_CONFIG, TRACKER_NEXT_ACTION_LABELS } from '../const'
import {
  getEndedApplicationStage,
  transitionJobWorkflow,
} from '@/modules/tracker/domain/process/workflow'

export interface TrackerNextAction {
  label: string
  targetStatus: ApplicationStatus | null
  emphasize: 'primary' | 'neutral'
}

export interface TrackerMetaSummary {
  hasResume: boolean
  hasJobUrl: boolean
  hasSalary: boolean
  activeSubStageLabel: string | null
}

export function autoCompleteStages(
  currentStatus: ApplicationStatus,
  newStatus: ApplicationStatus,
  stageDetails: StageDetail[],
  autoSetCurrentDate = false,
): StageDetail[] {
  return transitionJobWorkflow(
    {
      status: currentStatus,
      stage_details: stageDetails,
      interview_sub_stages: [],
    },
    newStatus,
    autoSetCurrentDate ? trackerBusinessDate(new Date()) : '',
    () => crypto.randomUUID(),
  ).stage_details
}

export function getTrackerNextAction(job: JobApplication): TrackerNextAction {
  switch (job.status) {
    case 'saved':
      return {
        label: TRACKER_NEXT_ACTION_LABELS.saved,
        targetStatus: 'applied',
        emphasize: 'primary',
      }
    case 'applied':
      return {
        label: TRACKER_NEXT_ACTION_LABELS.applied,
        targetStatus: 'assessment',
        emphasize: 'primary',
      }
    case 'assessment':
      return {
        label: TRACKER_NEXT_ACTION_LABELS.assessment,
        targetStatus: 'screen',
        emphasize: 'primary',
      }
    case 'screen':
      return {
        label: TRACKER_NEXT_ACTION_LABELS.screen,
        targetStatus: 'written',
        emphasize: 'primary',
      }
    case 'written':
      return {
        label: TRACKER_NEXT_ACTION_LABELS.written,
        targetStatus: 'interview',
        emphasize: 'primary',
      }
    case 'interview':
      return {
        label: TRACKER_NEXT_ACTION_LABELS.interview,
        targetStatus: null,
        emphasize: 'primary',
      }
    case 'offer':
      return {
        label: TRACKER_NEXT_ACTION_LABELS.offer,
        targetStatus: null,
        emphasize: 'neutral',
      }
    case 'rejected':
      return {
        label: TRACKER_NEXT_ACTION_LABELS.rejected,
        targetStatus: null,
        emphasize: 'neutral',
      }
    default:
      return { label: '查看详情', targetStatus: null, emphasize: 'neutral' }
  }
}

export function getTrackerProgressHint(job: JobApplication) {
  if (job.status === 'interview') {
    const activeSubStage = job.interview_sub_stages.find(
      (stage) => stage.status === '进行中',
    )

    if (activeSubStage) {
      return `面试中：正在进行${activeSubStage.label}`
    }

    const completedSubStageCount = job.interview_sub_stages.filter(
      (stage) => stage.status === '已完成',
    ).length

    if (completedSubStageCount > 0) {
      return `面试中：已完成 ${completedSubStageCount} 轮，等待下一轮安排`
    }

    return '面试中：等待安排首轮或补充面试记录'
  }

  if (job.status === 'offer')
    return '已进入积极结果阶段，建议尽快记录决策与后续安排'

  if (job.status === 'rejected') {
    const endedAt = getEndedApplicationStage(job)

    return endedAt
      ? `结束于：${APPLICATION_STATUS_CONFIG[endedAt].label}`
      : '流程已结束，建议补充原因或记录复盘信息'
  }

  const currentStage = job.stage_details.find(
    (stage) => stage.stage === job.status,
  )

  const stageDate = currentStage?.start_date

  switch (job.status) {
    case 'saved':
      return '已保存职位信息，下一步建议尽快投递'
    case 'applied':
      return stageDate
        ? `已投递，正在等待初筛反馈`
        : '已投递，建议补充投递时间与反馈记录'
    case 'screen':
      return '简历筛选中，等待进入下一轮流程'
    case 'assessment':
      return '测评中，建议记录测评安排与反馈'
    case 'written':
      return '笔试中，建议记录笔试安排与反馈'
    default:
      return '查看详情以补充更多跟进记录'
  }
}

export function getTrackerMetaSummary(job: JobApplication): TrackerMetaSummary {
  const activeSubStage = job.interview_sub_stages.find(
    (stage) => stage.status === '进行中',
  )

  return {
    hasResume: Boolean(job.resume_id),
    hasJobUrl: Boolean(job.job_url),
    hasSalary: Boolean(job.salary),
    activeSubStageLabel: activeSubStage?.label ?? null,
  }
}
