// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import store from '..'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { deferred } from '../../../../../../tests/support/vitest/deferred'

const api = vi.hoisted(() => ({
  subscribe: vi.fn(),
  page: vi.fn(),
  counts: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/library-events', () => ({
  subscribeToResumeConfigUpdates: api.subscribe,
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/library', () => ({
  getResumeLibraryPage: api.page,
  getResumeLibraryCounts: api.counts,
}))

vi.mock('@/modules/resume/adapters/indexeddb/library-index', () => ({
  getOrderedOfflineResumeIds: async () => ['local-a'],
  getOfflineResumeLibraryGroups: async () => ({
    counts: { all: 1, roots: 1, variants: 0, readyVariants: 0, pending: 0 },
  }),
}))

vi.mock('@/modules/resume/adapters/indexeddb/summaries', () => ({
  getOfflineResumeSummariesByIds: async () => [local],
}))

const state = store.getState

const local = {
  resume_id: 'local-a',
  display_name: '本地简历',
  description: '',
  data: {},
  created_at: '2026-01-01',
  type: 'default' as const,
  isOffline: true,
}

const cloud = { resume_id: 'cloud', display_name: '在线简历', updated_at: 'v1' }
const ids = () => state().libraryItems.map((r) => r.resume_id)
const refresh = vi.fn()
const invalidate = vi.fn()
const stop = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)
  api.page.mockResolvedValue([cloud])

  api.counts.mockResolvedValue({
    all: 1,
    roots: 1,
    variants: 0,
    readyVariants: 0,
    pending: 0,
  })

  api.subscribe.mockResolvedValue(stop)

  store.setState({
    refreshLibrary: refresh,
    invalidateLibraryUpdate: invalidate,
    invalidateLibrary: vi.fn(),
    libraryActive: false,
  })
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
})

test('添加和修改本地简历时当前页和离线候选同步，重复添加不改变位置', () => {
  store.setState({ libraryItems: [local] })
  state().addResume(local)
  state().addResume(local)

  state().updateResume('local-a', {
    display_name: '修改',
    description: '开发',
    updated_at: 'v2',
  })

  expect(ids()).toEqual(['local-a'])
  expect(state().offlineResumes).toEqual(state().libraryItems)

  expect(state().offlineResumes[0]).toMatchObject({
    display_name: '修改',
    updated_at: 'v2',
  })

  expect(invalidate).toHaveBeenCalledWith('local-a', 'v2')
})

test('分页忽略本次删除回声且不提前释放写锁，外部更新按实际版本失效，离开后解除迟到订阅', async () => {
  store.setState({ libraryActive: true, _localDeletingIds: new Set(['mine']) })

  const unsubscribe = state().setupRealtimeSubscription()
  const notify = api.subscribe.mock.calls[0][0]

  notify({ eventType: 'DELETE', old: { resume_id: 'mine' } })
  expect(refresh).not.toHaveBeenCalled()
  expect(state()._localDeletingIds).toEqual(new Set(['mine']))
  notify({ eventType: 'UPDATE', new: cloud })
  expect(invalidate).toHaveBeenCalledWith('cloud', 'v1')
  notify({ eventType: 'DELETE', old: { resume_id: 'other' } })
  expect(refresh).toHaveBeenCalledOnce()
  unsubscribe()
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce())
})

async function openPage() {
  store.setState(store.getInitialState(), true)
  state().resetLibraryAccount('owner')
  await state().loadLibraryPage()

  const unsubscribe = state().setupRealtimeSubscription()
  const notify = api.subscribe.mock.calls[0][0]
  const remove = () => notify({ eventType: 'DELETE', old: cloud })

  return { unsubscribe, notify, remove }
}

test.each(['退订', '切号', '切号并退订'])(
  '外部删除重读尚未返回时%s，忽略迟到结果和后续回调',
  async (mode) => {
    const { unsubscribe, remove } = await openPage()
    const hold = deferred<unknown>()

    api.page.mockReturnValueOnce(hold.promise)
    remove()

    if (mode.startsWith('切号')) state().resetLibraryAccount('next')
    if (mode.endsWith('退订')) {
      unsubscribe()
      state().cancelLibraryLoad()
    }

    hold.resolve([])
    await vi.dynamicImportSettled()
    remove()
    expect(api.page).toHaveBeenCalledTimes(2)
    expect(ids()).toEqual(mode.startsWith('切号') ? [] : ['local-a', 'cloud'])
    unsubscribe()
    expect(stop).toHaveBeenCalledOnce()
  },
)

test.each(['INSERT', 'UPDATE', 'DELETE'])(
  '外部删除后又收到 %s，迟到的第一次重读不能恢复旧标题或已删除的稿件',
  async (eventType) => {
    const { unsubscribe, remove, notify } = await openPage()
    const hold = deferred<unknown>()
    const latest = { ...cloud, display_name: '新名称', updated_at: 'v2' }

    api.page
      .mockReturnValueOnce(hold.promise)
      .mockResolvedValueOnce(eventType === 'DELETE' ? [] : [latest])

    remove()
    notify({ eventType, new: latest, old: cloud })
    await vi.waitFor(() => expect(state().libraryLoading).toBe(false))
    hold.resolve([cloud])
    await vi.dynamicImportSettled()

    expect(
      state()
        .libraryItems.filter((r) => !r.isOffline)
        .map((r) => r.display_name),
    ).toEqual(eventType === 'DELETE' ? [] : ['新名称'])

    expect(ids()).toContain('local-a')
    expect(api.page).toHaveBeenCalledTimes(3)
    unsubscribe()
  },
)

test('刷新遇到断线保留可操作的旧页，重连时只读当前页', async () => {
  const { unsubscribe, remove } = await openPage()

  api.page.mockRejectedValueOnce(Error('断线')).mockResolvedValueOnce([])
  remove()
  await vi.waitFor(() => expect(state().libraryError).toBe('断线'))
  expect(ids()).toEqual(['local-a', 'cloud'])
  api.subscribe.mock.calls[0][1]('SUBSCRIBED')
  await vi.waitFor(() => expect(ids()).toEqual(['local-a']))
  expect(state().libraryError).toBeNull()
  expect(api.page).toHaveBeenCalledTimes(3)
  unsubscribe()
})

test('非活跃列表不读全库或接收实时增删改，重复退订安全', async () => {
  const unsubscribe = state().setupRealtimeSubscription()
  const notify = api.subscribe.mock.calls[0][0]

  for (const eventType of ['INSERT', 'UPDATE', 'DELETE'])
    notify({ eventType, new: cloud, old: cloud })
  expect(refresh).not.toHaveBeenCalled()
  expect(invalidate).not.toHaveBeenCalled()
  expect(api.page).not.toHaveBeenCalled()
  unsubscribe()
  unsubscribe()
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce())
})

test('分页就绪、断线重连与恢复可见分别补读，隐藏或取消时不发请求', () => {
  store.setState({ libraryActive: true })

  const stop = state().setupRealtimeSubscription()
  const status = api.subscribe.mock.calls[0][1]

  status('SUBSCRIBED')
  expect(refresh).toHaveBeenCalledTimes(1)
  status('CHANNEL_ERROR')
  expect(refresh).toHaveBeenCalledTimes(1)
  status('SUBSCRIBED')
  expect(refresh).toHaveBeenCalledTimes(2)

  const visibility = vi
    .spyOn(document, 'visibilityState', 'get')
    .mockReturnValue('hidden')

  document.dispatchEvent(new Event('visibilitychange'))
  status('TIMED_OUT')
  status('SUBSCRIBED')
  expect(refresh).toHaveBeenCalledTimes(2)
  visibility.mockReturnValue('visible')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(refresh).toHaveBeenCalledTimes(3)
  stop()
  status('SUBSCRIBED')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(refresh).toHaveBeenCalledTimes(3)
  visibility.mockRestore()
})

test.each(['早到', '迟到', '缺失', '未知', '相邻更新', '无版本'])(
  '同步回声%s，仅合并同一代次、同一目标和版本的读取',
  (mode) => {
    const row = {
      ...local,
      ...cloud,
      isOffline: false,
      updated_at: '2026-12-01T10:00:00.432123Z',
    }

    store.setState({
      libraryActive: true,
      isSyncing: true,
      syncingIds: new Set(['local-a', row.resume_id]),
    })

    const stop = state().setupRealtimeSubscription()
    const notify = api.subscribe.mock.calls[0][0]

    const emit = () =>
      notify({
        eventType: 'INSERT',
        new: {
          ...row,
          updated_at:
            mode === '无版本' ? undefined : '2026-12-01 10:00:00.432123+00',
        },
      })

    if (mode !== '迟到' && mode !== '缺失') emit()
    if (mode !== '未知') {
      state().refreshLibrary()
      store.setState({ libraryItems: [row] })
    }

    store.setState({ isSyncing: false, syncingIds: new Set() })

    if (mode === '迟到') emit()

    expect(refresh).toHaveBeenCalledTimes(mode === '无版本' ? 2 : 1)

    if (mode === '相邻更新') {
      notify({
        eventType: 'UPDATE',
        new: { ...row, updated_at: '2026-12-01T10:00:00.432124Z' },
      })

      expect(invalidate).toHaveBeenCalledWith(
        row.resume_id,
        '2026-12-01T10:00:00.432124Z',
      )
    }

    stop()
  },
)

test('回执前收到不同稿件或相邻版本时不合并，换号后不追补旧目标', () => {
  const row = {
    ...local,
    ...cloud,
    isOffline: false,
    updated_at: '2026-12-01T10:00:00.432123Z',
  }

  store.setState({
    libraryActive: true,
    isSyncing: true,
    syncingIds: new Set(['local-a', row.resume_id]),
  })

  const stop = state().setupRealtimeSubscription()
  const notify = api.subscribe.mock.calls[0][0]

  notify({ eventType: 'INSERT', new: row })
  notify({ eventType: 'INSERT', new: { ...row, resume_id: 'different' } })
  expect(refresh).toHaveBeenCalledOnce()

  store.setState({
    libraryItems: [{ ...row, updated_at: '2026-12-01T10:00:00.432124Z' }],
    isSyncing: false,
    syncingIds: new Set(),
  })

  expect(refresh).toHaveBeenCalledTimes(2)

  store.setState({
    isSyncing: true,
    syncingIds: new Set(['local-a', row.resume_id]),
  })

  notify({ eventType: 'INSERT', new: row })
  state().resetLibraryAccount('next')
  expect(refresh).toHaveBeenCalledTimes(2)
  stop()
})
