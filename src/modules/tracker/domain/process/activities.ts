import type {
  ApplicationStatus,
  JobApplication,
  TrackerActivity,
} from '../../contracts/jobs'
import { STATUS_LABELS, APPLICATION_STATUS_ORDER } from './status'

// 构造一条「状态推进/回退」活动。所有改状态入口共用，保证时间线记录一致。
export function buildStatusChangeActivity(
  fromStatus: ApplicationStatus,
  toStatus: ApplicationStatus,
  activity: Pick<TrackerActivity, 'id' | 'at'>,
): TrackerActivity {
  const toLabel = STATUS_LABELS[toStatus]
  const fromIdx = APPLICATION_STATUS_ORDER.indexOf(fromStatus)
  const toIdx = APPLICATION_STATUS_ORDER.indexOf(toStatus)

  // rejected 不在历史漏斗顺序中；终态返回在办阶段也属于纠正进度。
  const verb =
    toStatus === 'rejected'
      ? '结束流程于'
      : fromStatus === 'rejected' || toIdx < fromIdx
        ? '回退到'
        : '推进到'

  return {
    id: activity.id,
    type: 'status_change',
    label: `${verb}「${toLabel}」`,
    at: activity.at,
    ...((toStatus === 'rejected' || toStatus === 'offer') &&
    fromStatus !== 'offer' &&
    fromStatus !== 'rejected'
      ? {
          note: `${toStatus === 'rejected' ? '结束于' : '录用于'}：${STATUS_LABELS[fromStatus]}`,
        }
      : {}),
  }
}

// 在既有 activities 上追加一条状态变更（供改状态时统一调用）
export function appendStatusChangeActivity(
  job: Pick<JobApplication, 'status' | 'activities'>,
  toStatus: ApplicationStatus,
  activity: Pick<TrackerActivity, 'id' | 'at'>,
): TrackerActivity[] {
  return [
    ...job.activities,
    buildStatusChangeActivity(job.status, toStatus, activity),
  ]
}
