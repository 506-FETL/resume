import { TrackerProcessError, type TrackerFailure } from '../contracts/errors'

const errors = {
  authentication: {
    message: '请先登录',
    description: '需要登录后才能查看职位追踪',
  },
  network: {
    message: '网络连接失败',
    description: '请检查网络连接后重试',
  },
  forbidden: {
    message: '权限不足',
    description: '无法访问职位数据，请联系管理员',
  },
  database: {
    message: '数据库错误',
    description: '数据表可能不存在或结构异常',
  },
} satisfies Record<
  Exclude<TrackerFailure, 'unknown' | 'temporary'>,
  { message: string; description: string }
>

export function getTrackerLoadErrorMeta(error: unknown) {
  if (
    error instanceof TrackerProcessError &&
    error.reason !== 'unknown' &&
    error.reason !== 'temporary'
  )
    return errors[error.reason]

  return {
    message: '加载失败',
    description: error instanceof Error ? error.message : '',
  }
}
