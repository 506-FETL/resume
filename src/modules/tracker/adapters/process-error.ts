import type { PostgrestResponse } from '@supabase/supabase-js'
import {
  TrackerProcessError,
  WorkflowRevisionConflict,
  type TrackerFailure,
} from '../contracts/errors'

export function trackerLoginRequired(message = '用户未登录') {
  return new TrackerProcessError(message, null, 'authentication')
}

export function trackerRows<T>({ data, error, status }: PostgrestResponse<T>) {
  if (error) throw trackerProcessError(error, status)
  if (!Array.isArray(data))
    throw trackerProcessError('暂时无法读取岗位，请重试')

  return data
}

function failureReason(
  message: string,
  code = '',
  status?: number,
): TrackerFailure {
  if (status === 401) return 'authentication'
  if (status === 403) return 'forbidden'
  if (['PGRST301', 'PGRST303', '28000'].includes(code)) return 'authentication'
  if (code === '42501') return 'forbidden'
  if (['42P01', '42703', 'PGRST205'].includes(code)) return 'database'
  if (status === 0) return 'network'
  if (status && (status === 408 || status === 429 || status >= 500))
    return 'temporary'

  if (/未登[录陆]|请先登[录陆]|not authenticated/i.test(message))
    return 'authentication'
  if (/network|fetch/i.test(message)) return 'network'
  if (/permission|policy/i.test(message)) return 'forbidden'
  if (/database|relation/i.test(message)) return 'database'

  return 'unknown'
}

export function trackerProcessError(
  cause: unknown,
  status?: number,
  display?: string,
  code?: string,
) {
  if (cause instanceof TrackerProcessError) return cause

  const error = (cause ?? {}) as {
    message?: string
    code?: string
    details?: string
    status?: number
  }

  const message =
    typeof cause === 'string'
      ? cause
      : typeof error.message === 'string'
        ? error.message
        : '未知错误'

  const reason = code ?? error.code

  if (reason === '55P03' || reason === '40P01')
    return new TrackerProcessError(
      '相关记录正在更新，本次操作未完成，请稍后重试。',
    )
  if (message === 'workflow_revision_conflict')
    return new WorkflowRevisionConflict(cause)

  const messages: Record<string, string> = {
    active_process_conflict:
      '这家公司已有进行中的岗位，请先结束该流程，或修改公司的并行规则。',
    submission_required: '请先记录本次投递，原件可以不附。',
    reopen_required: '请使用“恢复流程”，保留此前的结束和面试记录。',
    referral_company_conflict:
      '这个岗位有关联的转岗流程，请先调整这些流程的公司关联。',
    invalid_referral: '转岗来源必须是同一家公司下的其他岗位。',
    company_not_found: '公司不存在或无权访问，请重新选择。',
    company_policy_conflict: '公司规则已变化，请刷新后重试。',
    job_creation_conflict: '该岗位已保存，内容与当前表单不同，请刷新后核对。',
    invalid_job_fields: '职位信息不完整，请刷新后核对。',
    resume_not_found: '简历不存在或无权访问。',
    job_not_found: '岗位不存在或无权访问。',
    invalid_activity_edit: '流程事件不能修改，请重新核对笔记。',
    invalid_transition: '职位进度已变化，请重新核对。',
    invalid_reopen: '当前流程不能恢复，请重新加载后确认。',
  }

  return new TrackerProcessError(
    display ?? messages[message] ?? message,
    message === 'active_process_conflict' ? (error.details ?? null) : null,
    failureReason(message, reason, status ?? error.status),
    { cause },
  )
}
