import { expect, test } from 'vitest'
import { sanitizeAppRedirect } from '../redirect'
import { authErrorMessage } from '../../../adapters/auth-error'
import { AuthApiError } from '@supabase/supabase-js'

test.each([
  ['/', '/workspace'],
  ['/?id=a#data', '/workspace?id=a#data'],
  ['/profile/../resume?id=ab#edit', '/resume?id=ab#edit'],
  ['/share/显示', '/share/%E6%98%BE%E7%A4%BA'],
  ['/resume?query=%2F%2F#%', '/resume?query=%2F%2F#%'],
])('站内地址保留合法查询和锚点 %s', (input, expected) => {
  expect(sanitizeAppRedirect(input)).toBe(expected)
})

test.each([
  null,
  undefined,
  '',
  'https://example.test',
  'profile',
  '//other.test',
  '/\\example.test',
  '/%255cexample.test',
  '/%252Fexternal',
  '/abc%',
  '/%00',
  '/x\u007f',
  '/x\n',
  '/a/..//host',
  '/%2525252541',
])('不可信或损坏的地址使用指定回退页 %j', (target) => {
  expect(sanitizeAppRedirect(target, '/workspace')).toBe('/workspace')
})

test('登录错误使用业务提示，不显示原始错误信息', () => {
  expect(
    authErrorMessage(new AuthApiError('raw', 400, 'weak_password'), '失败'),
  ).toContain('密码强度不足')

  for (const error of [
    new AuthApiError('raw', 500, undefined),
    new AuthApiError('raw', 422, 'unknown'),
    'raw',
    null,
  ]) {
    expect(authErrorMessage(error, '失败')).toBe('失败')
  }
})
