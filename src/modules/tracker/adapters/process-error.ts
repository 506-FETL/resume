import {
  TrackerProcessError,
  WorkflowRevisionConflict,
  JobFieldsConflict,
  type TrackerFailure,
} from '../contracts/errors'

export function trackerLoginRequired(message = '用户未登录') {
  return new TrackerProcessError(message, null, 'authentication')
}

interface TrackerResponseError {
  message: string
  name?: string
  details?: string
  code?: string
  status?: number
}

function responseError(cause: unknown): TrackerResponseError {
  if (typeof cause === 'string') return { message: cause }
  if (!cause || typeof cause !== 'object') return { message: '未知错误' }

  const { message, name, code, status, details } = cause as Record<
    string,
    unknown
  >

  return {
    message: typeof message === 'string' ? message : '未知错误',
    name: typeof name === 'string' ? name : undefined,
    code: typeof code === 'string' ? code : undefined,
    status: typeof status === 'number' ? status : undefined,
    details: typeof details === 'string' ? details : undefined,
  }
}

function failureReason(
  error: TrackerResponseError,
  status = error.status,
): TrackerFailure {
  if (status === 401) return 'authentication'
  if (status === 403) return 'forbidden'
  if (
    error.code === 'PGRST301' ||
    error.code === 'PGRST303' ||
    error.code === '28000'
  )
    return 'authentication'
  if (error.code === '42501') return 'forbidden'
  if (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST205'
  )
    return 'database'
  if (
    status === 0 ||
    error.name === 'FunctionsFetchError' ||
    error.code === 'ECONNRESET' ||
    error.code === 'ETIMEDOUT'
  )
    return 'network'
  if (
    status === 408 ||
    status === 429 ||
    status === 499 ||
    (status !== undefined && status >= 500 && status < 600)
  )
    return 'temporary'

  // 旧会话和浏览器的连接失败有时只有消息，限定在此处兼容。
  if (/未登[录陆]|请先登[录陆]|not authenticated/i.test(error.message))
    return 'authentication'
  if (/network|fetch/i.test(error.message)) return 'network'
  if (/permission|policy/i.test(error.message)) return 'forbidden'
  if (/database|relation/i.test(error.message)) return 'database'

  return 'unknown'
}

export function trackerProcessError(
  cause: unknown,
  status?: number,
  display?: string,
  code?: string,
) {
  if (cause instanceof TrackerProcessError) return cause

  const error = responseError(cause)

  if (code) error.code = code

  if (error.code === '55P03' || error.code === '40P01')
    return new TrackerProcessError(
      '相关记录正在更新，本次操作未完成，请稍后重试。',
    )
  if (error.message === 'job_fields_conflict')
    return new JobFieldsConflict(cause)
  if (error.message === 'workflow_revision_conflict')
    return new WorkflowRevisionConflict(cause)

  const messages: Record<string, string> = {
    tracker_board_conflict: '卡片位置已变化，请重新加载看板后重试。',
    invalid_board_placement: '目标位置已变化，请重新拖动。',
    invalid_company_logo: '公司标志无效，请重新选择。',
    active_process_conflict:
      '这家公司已有进行中的岗位，请先结束该流程，或修改公司的并行规则。',
    submission_required: '请先记录本次投递，原件可以不附。',
    reopen_required: '请使用“恢复流程”，保留此前的结束和面试记录。',
    referral_company_conflict:
      '这个岗位有关联的转岗流程，请先调整这些流程的公司关联。',
    invalid_referral: '转岗来源必须是同一家公司下的其他岗位。',
    company_not_found: '公司不存在或无权访问，请重新选择。',
    invalid_job_fields: '职位信息不完整，请刷新后核对。',
    resume_not_found: '简历不存在或无权访问。',
    job_not_found: '岗位不存在或无权访问。',
    invalid_activity_edit: '流程事件不能修改，请重新核对笔记。',
    invalid_transition: '职位进度已变化，请重新核对。',
    invalid_reopen: '当前流程不能恢复，请重新加载后确认。',
  }

  return new TrackerProcessError(
    display ?? messages[error.message] ?? error.message,
    error.message === 'active_process_conflict'
      ? (error.details ?? null)
      : null,
    failureReason(error, status),
    { cause },
  )
}
