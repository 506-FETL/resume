import { expect, it } from 'vitest'
import { canReuseConnection, canReleaseConnection } from '../connection'

it('仅复用同一房间的就绪连接，仅允许当前激活或主动关闭释放它', () => {
  expect(canReuseConnection('a', 'a', true)).toBe(true)
  expect(canReuseConnection('a', 'b', true)).toBe(false)
  expect(canReuseConnection('a', 'a', false)).toBe(false)
  expect(canReleaseConnection(2, 1)).toBe(false)
  expect(canReleaseConnection(2, 2)).toBe(true)
  expect(canReleaseConnection(2)).toBe(true)
})
