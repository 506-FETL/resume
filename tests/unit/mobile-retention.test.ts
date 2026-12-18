// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import { createStore } from 'zustand'
import * as offline from '@/lib/offline-resume-manager/library-index'
import {
  clearCache,
  createLibraryRuntime,
  getQueryCache,
  readIndex,
} from '@/store/resume-library/library/cache'
import { createComposerSlice } from '@/store/assistant/composer-slice'
import { selectExperienceArchive } from '@/routes/experience'
import useUserStore from '@/store/user'
import { createDashboardResource } from '@/pages/index/hooks/dashboard-insights/resource-store'

test('搜索只保留最近三组结果，复用完整列表与最近访问的查询', () => {
  const runtime = createLibraryRuntime()
  const base = getQueryCache(runtime, '')

  base.completeItems = []

  for (let i = 0; i < 50; i++) getQueryCache(runtime, String(i))

  const recent = getQueryCache(runtime, '47')

  getQueryCache(runtime, '50')

  expect([...runtime.queries.keys()]).toEqual(['', '49', '47', '50'])
  expect(getQueryCache(runtime, '')).toBe(base)
  expect(getQueryCache(runtime, '47')).toBe(recent)
})

test('同一批搜索共用离线分组，刷新后重新读取', async () => {
  const runtime = createLibraryRuntime()

  const groups = vi
    .spyOn(offline, 'getOfflineResumeLibraryGroups')
    .mockResolvedValue({
      parents: new Set(),
      ready: new Set(),
      pending: new Set(),
      counts: { all: 20, roots: 20, variants: 0, readyVariants: 0, pending: 0 },
    })

  vi.spyOn(offline, 'getOfflineResumeLibraryIndex').mockResolvedValue({
    all: [],
    roots: [],
    variants: [],
    pending: [],
    variantCount: 0,
  })

  await Promise.all(
    ['', '研发', '产品'].map((query) => readIndex(runtime, null, query)),
  )

  expect(groups).toHaveBeenCalledTimes(1)

  clearCache(runtime)
  await readIndex(runtime, null, '产品')
  expect(groups).toHaveBeenCalledTimes(2)
})

test('快速连续搜索时复用未完成的查询，结果返回后再释放', async () => {
  const runtime = createLibraryRuntime()

  const empty = {
    all: [],
    roots: [],
    variants: [],
    pending: [],
    variantCount: 0,
  }

  let finish!: () => void

  const waiting = new Promise<typeof empty>((resolve) => {
    finish = () => resolve(empty)
  })

  vi.spyOn(offline, 'getOfflineResumeLibraryGroups').mockResolvedValue({
    parents: new Set(),
    ready: new Set(),
    pending: new Set(),
    counts: { all: 20, roots: 20, variants: 0, readyVariants: 0, pending: 0 },
  })

  const index = vi
    .spyOn(offline, 'getOfflineResumeLibraryIndex')
    .mockResolvedValue(empty)
    .mockReturnValueOnce(waiting)

  const first = readIndex(runtime, null, '首个')

  for (const query of ['一', '二', '三']) await readIndex(runtime, null, query)

  expect(runtime.queries.has('首个')).toBe(true)

  const repeated = readIndex(runtime, null, '首个')

  for (const query of ['四', '五', '六']) await readIndex(runtime, null, query)

  finish()
  await Promise.all([first, repeated])
  expect(index).toHaveBeenCalledTimes(7)
  expect([...runtime.queries.keys()]).toEqual(['', '四', '五', '六'])
})

test('慢分包返回前离开又后退，只订阅一次并在离开时释放', async () => {
  const url = window.location.href

  window.history.replaceState(null, '', '/experience')

  const stop = vi.fn()
  const subscribe = vi.spyOn(useUserStore, 'subscribe').mockReturnValue(stop)

  try {
    selectExperienceArchive('initial')
    selectExperienceArchive()
    selectExperienceArchive('initial')
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(subscribe).toHaveBeenCalled())
  } finally {
    selectExperienceArchive()
    window.history.replaceState(null, '', url)
  }

  expect(subscribe).toHaveBeenCalledTimes(1)
  expect(stop).toHaveBeenCalledTimes(1)
})

test('助手保留回焦能力，状态不强引用已经移除的来源按钮', () => {
  const store = createStore(createComposerSlice)
  const trigger = document.createElement('button')
  const source = { sourceId: 'one', versionId: 'v1', name: '合成资料' }

  store.getState().openSourceViewer(source, trigger)

  const reference = store.getState().sourceViewer?.returnFocus

  expect(reference).toBeInstanceOf(WeakRef)
  expect(reference?.deref()).toBe(trigger)
})

test('访客回到工作台不重复通知相同统计，登录与登出仍切换资源', async () => {
  const fetcher = vi.fn(async (owner: string) => [owner])
  const resource = createDashboardResource<string[]>([], fetcher)
  const notify = vi.fn()
  const unsubscribe = resource.useResource.subscribe(notify)

  resource.load(null)

  const anonymous = resource.useResource.getState()

  resource.disconnect(false)
  resource.load(null)
  expect(resource.useResource.getState()).toBe(anonymous)
  expect(notify).toHaveBeenCalledTimes(1)
  expect(fetcher).not.toHaveBeenCalled()
  resource.disconnect(true)
  resource.load('A')
  await Promise.resolve()
  expect(resource.useResource.getState().data).toEqual(['A'])
  resource.disconnect(true)
  resource.load(null)
  expect(resource.useResource.getState().data).toEqual([])
  expect(resource.useResource.getState().hasLoaded).toBe(true)
  unsubscribe()
})
