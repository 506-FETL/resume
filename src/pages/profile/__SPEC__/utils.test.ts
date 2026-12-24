import { test, expect } from 'vitest'
import { formatProfileDate, getDeviceInfo, getLoginMethod } from '../utils'

test.each([
  ['iPad Safari/1', 'iPadOS · Safari', true],
  ['iPhone CriOS/1 Safari/1', 'iOS · Chrome', true],
  ['Android Chrome/1 EdgA/1', 'Android · Edge', true],
  ['Windows Firefox/2', 'Windows · Firefox', false],
  ['Mac Safari/1', 'macOS · Safari', false],
  ['CrOS Linux Chrome/1', 'ChromeOS · Chrome', false],
  ['Linux', 'Linux · 其他浏览器', false],
  ['', '未知系统 · 其他浏览器', false],
])('会话信息区分设备与浏览器 %s', (agent, name, mobile) => {
  expect(getDeviceInfo(agent)).toEqual({ mobile, name })
})

test('账号资料缺少日期或登录方式时显示未知，保留不认识的提供商', () => {
  expect(formatProfileDate()).toBe('未知')
  expect(formatProfileDate('bad')).toBe('未知')
  expect(formatProfileDate('2026-12-22T13:00:00')).toBe('2026年12月22日')
  expect(getLoginMethod()).toBe('未知')
  expect(getLoginMethod('github')).toBe('GitHub')
  expect(getLoginMethod('email')).toBe('邮箱密码')
  expect(getLoginMethod('toString')).toBe('toString')
  expect(getLoginMethod('company')).toBe('company')
})
