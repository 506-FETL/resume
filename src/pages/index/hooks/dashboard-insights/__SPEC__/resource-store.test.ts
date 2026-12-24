// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { createDashboardResource } from '../resource-store'

test('访客回到工作台不重复通知相同统计，登录与登出仍切换资源', async () => {
  const fetcher = vi.fn(async (owner: string) => [owner])
  const resource = createDashboardResource<string[]>([])
  const notify = vi.fn()
  const unsubscribe = resource.useResource.subscribe(notify)

  resource.load()

  const anonymous = resource.useResource.getState()

  resource.disconnect(false)
  resource.load()
  expect(resource.useResource.getState()).toBe(anonymous)
  expect(notify).toHaveBeenCalledTimes(1)
  anonymous.retry()
  expect(fetcher).not.toHaveBeenCalled()
  resource.disconnect(true)
  resource.load(() => fetcher('A'))
  await Promise.resolve()
  expect(resource.useResource.getState().data).toEqual(['A'])
  resource.disconnect(true)
  resource.load()
  expect(resource.useResource.getState().data).toEqual([])
  expect(resource.useResource.getState().hasLoaded).toBe(true)
  unsubscribe()
})
