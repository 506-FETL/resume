import { trackerProcessError } from '../../adapters/process-error'
import { expect, test } from 'vitest'
import { getTrackerLoadErrorMeta } from '../load-error'
import { getTrackerErrorMessage } from '../../contracts/errors'

test.each([
  ['用户未登录', '请先登录'],
  ['用户未登陆', '请先登录'],
  ['请先登录', '请先登录'],
  ['Network request failed', '网络连接失败'],
  ['not authenticated', '请先登录'],
  ['fetch failed', '网络连接失败'],
  ['policy denied', '权限不足'],
  ['missing relation', '数据库错误'],
  ['other', '加载失败'],
])('读取失败时区分 %s 的原因', (detail, label) => {
  expect(
    getTrackerLoadErrorMeta(trackerProcessError(new Error(detail))).message,
  ).toBe(label)

  expect(getTrackerErrorMessage(new Error(detail))).toBe(detail)
  expect(getTrackerErrorMessage(null, '重试')).toBe('重试')
})

test('提交错误仅使用 Error 对象携带的消息，保留非异常输入的回退文案', () => {
  expect(getTrackerLoadErrorMeta(null)).toEqual({
    message: '加载失败',
    description: '',
  })

  expect(getTrackerErrorMessage({ message: '内部对象' })).toBe('未知错误')
})

test.each([
  [401, '42501', '请先登录'],
  [403, '', '权限不足'],
  [400, '42501', '权限不足'],
  [400, '42P01', '数据库错误'],
  [400, 'PGRST301', '请先登录'],
  [0, '', '网络连接失败'],
] as const)('结构化状态 %i 和错误码 %s 优先于文案', (status, code, message) => {
  const error = trackerProcessError({ message: 'network', code }, status)

  expect(getTrackerLoadErrorMeta(error).message).toBe(message)
  expect(trackerProcessError(error)).toBe(error)
})

test('流程冲突保留关联岗位，未知异常使用原始描述', () => {
  expect(
    trackerProcessError({
      message: 'active_process_conflict',
      details: 'other',
    }).conflictJobId,
  ).toBe('other')

  expect(getTrackerLoadErrorMeta(Error('稍后再试'))).toEqual({
    message: '加载失败',
    description: '稍后再试',
  })
})
