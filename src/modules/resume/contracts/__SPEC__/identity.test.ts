import { expect, test } from 'vitest'
import {
  isCloudResumeId,
  isOfflineResumeId,
  offlineResumeId,
} from '../identity'

test('同一创建操作在各入口生成唯一稳定的本地简历标识，未指定目标仍可刷新云端', () => {
  const operation = '00000000-0000-0000-0000-000000000123'
  const local = offlineResumeId(operation)

  expect(local).toBe('local-' + operation)
  expect(isOfflineResumeId(local)).toBe(true)
  expect(isCloudResumeId(local)).toBe(false)
  expect(isCloudResumeId(operation)).toBe(true)
  expect(isOfflineResumeId(operation)).toBe(false)
  expect(isOfflineResumeId('local-legacy')).toBe(true)
  expect(isOfflineResumeId(undefined)).toBe(false)
})
