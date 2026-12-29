import type { TimelineNoteCommand } from '../../contracts/commands'
import type {
  ApplicationStatus,
  JobApplication,
  TrackerActivity,
} from '../../contracts/jobs'
import {
  STATUS_LABELS,
  APPLICATION_STATUS_ORDER,
  isTerminalStatus,
} from './status'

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
    from_stage: fromStatus,
    to_stage: toStatus,
    label: `${verb}「${toLabel}」`,
    at: activity.at,
    ...(isTerminalStatus(toStatus) && !isTerminalStatus(fromStatus)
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

// 结构化事件按真实前后态展示，旧记录沿用当时的文案。此投影不参与整组活动写回。
export function describeTrackerActivity(
  activity: TrackerActivity,
): TrackerActivity {
  if (
    activity.type === 'workflow_resume' &&
    activity.resume_details &&
    !activity.label
  )
    return { ...activity, label: '恢复流程' }

  if (
    activity.type !== 'status_change' ||
    activity.from_stage === undefined ||
    activity.to_stage === undefined
  )
    return activity

  return buildStatusChangeActivity(
    activity.from_stage,
    activity.to_stage,
    activity,
  )
}

export function canEditNote(activity: TrackerActivity) {
  return activity.type === 'note'
}

// 岗位历史只能由状态转换、恢复或投递事务产生。用户命令只修改自己看到的笔记。
export function changeTimelineNotes(
  current: TrackerActivity[],
  command: TimelineNoteCommand,
  stamp: () => Pick<TrackerActivity, 'id' | 'at'>,
): TrackerActivity[] {
  if (command.kind === 'remove') {
    const retained = current.filter(
      (item) => !canEditNote(item) || command.notes.get(item.id) !== item.label,
    )

    if (
      !command.notes.size ||
      current.length - retained.length !== command.notes.size
    )
      throw new Error('记录已变化，请重新选择要删除的笔记')

    return retained
  }

  const text = command.text.trim()

  if (!text) throw new Error('请输入笔记内容')

  if (command.kind === 'add')
    return [...current, { ...stamp(), type: 'note', label: text }]

  const target = current.find((item) => item.id === command.id)

  if (!target || !canEditNote(target) || target.label !== command.original)
    throw new Error('笔记已变化，请核对后再编辑')

  return current.map((item) =>
    item === target ? { ...target, label: text } : item,
  )
}
