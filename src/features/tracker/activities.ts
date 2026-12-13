import type {
  ApplicationStatus,
  JobApplication,
  TrackerActivity,
} from './types'
import { APPLICATION_STATUS_CONFIG, APPLICATION_STATUS_ORDER } from './status'

// 构造一条「状态推进/回退」活动。所有改状态入口共用，保证时间线记录一致。
export function buildStatusChangeActivity(
  fromStatus: ApplicationStatus,
  toStatus: ApplicationStatus,
): TrackerActivity {
  const toLabel = APPLICATION_STATUS_CONFIG[toStatus].label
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
    id: crypto.randomUUID(),
    type: 'status_change',
    label: `${verb}「${toLabel}」`,
    at: new Date().toISOString(),
    ...((toStatus === 'rejected' || toStatus === 'offer') &&
    fromStatus !== 'offer' &&
    fromStatus !== 'rejected'
      ? {
          note: `${toStatus === 'rejected' ? '结束于' : '录用于'}：${APPLICATION_STATUS_CONFIG[fromStatus].label}`,
        }
      : {}),
  }
}

// 在既有 activities 上追加一条状态变更（供改状态时统一调用）
export function appendStatusChangeActivity(
  job: Pick<JobApplication, 'status' | 'activities'>,
  toStatus: ApplicationStatus,
): TrackerActivity[] {
  return [...job.activities, buildStatusChangeActivity(job.status, toStatus)]
}
