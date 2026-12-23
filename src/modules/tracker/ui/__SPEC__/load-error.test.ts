import { expect, test } from 'vitest'
import { getTrackerLoadErrorMeta } from '../load-error'
import { getTrackerErrorMessage } from '../../contracts/errors'

test.each([
  ['not authenticated', '请先登录'],
  ['fetch failed', '网络连接失败'],
  ['policy denied', '权限不足'],
  ['missing relation', '数据库错误'],
  ['other', '加载失败'],
])('读取失败时区分 %s 的原因', (detail, label) => {
  expect(getTrackerLoadErrorMeta(new Error(detail)).message).toBe(label)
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
