// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { preloadComponent } from '../preload-component'

test('入口预取和页面挂载复用同一请求，失败后可以重试', async () => {
  const Page = () => null

  const load = vi
    .fn(async () => ({ default: Page }))
    .mockRejectedValueOnce(new Error('分包不可用'))

  const page = preloadComponent(load)
  const first = page.load()
  const mounted = page.load()

  await Promise.allSettled([first, mounted])

  expect(load).toHaveBeenCalledTimes(1)
  expect(page.ready).toBeUndefined()
  await page.load()
  expect(page.ready).toBe(Page)
  expect(load).toHaveBeenCalledTimes(2)
})
