import { afterEach, expect, test, vi } from 'vitest'
import { scheduleBackground } from '../../../supabase/functions/shared/http/background'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('评论通知和分享计数由 Edge 在响应后继续执行', async () => {
  const waitUntil = vi.fn()

  vi.stubGlobal('EdgeRuntime', { waitUntil })

  scheduleBackground(Promise.resolve('计数完成'))

  expect(waitUntil).toHaveBeenCalledOnce()
  await expect(waitUntil.mock.calls[0][0]).resolves.toBe('计数完成')
})

test('后台任务失败只记录事件名，不输出任务中的正文和凭据', async () => {
  const waitUntil = vi.fn()

  vi.stubGlobal('EdgeRuntime', { waitUntil })

  const log = vi.spyOn(console, 'error').mockImplementation(() => {})

  scheduleBackground(
    Promise.reject(new Error('不应记录')),
    'view_counter_failed',
  )

  await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined()
  expect(log).toHaveBeenCalledOnce()

  expect(JSON.parse(log.mock.calls[0][0])).toEqual({
    timestamp: expect.any(String),
    event: 'view_counter_failed',
    level: 'error',
  })
})
