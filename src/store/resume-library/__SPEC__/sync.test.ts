// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import store from '../state'
import { deferred } from '../../../../tests/support/vitest/deferred'

const api = vi.hoisted(() => ({
  subscribe: vi.fn(),
  user: vi.fn(),
  cloud: vi.fn(),
  local: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/library-events', () => ({
  subscribeToResumeConfigUpdates: api.subscribe,
}))

vi.mock('@/lib/transport/supabase/session', () => ({
  readSessionUser: api.user,
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/sync', () => ({
  getAllResumesFromUser: api.cloud,
}))

vi.mock('@/modules/library/adapters/local-documents', () => ({
  getAllOfflineResumes: api.local,
}))

vi.mock('sonner', () => ({
  toast: {
    loading: vi.fn(() => 'notice'),
    dismiss: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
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
const ids = () => state().resumes.map((r) => r.resume_id)
const refresh = vi.fn()
const invalidate = vi.fn()
const stop = vi.fn()

beforeEach(() => {
  vi.resetAllMocks()
  api.user.mockResolvedValue({ id: 'owner' })
  api.cloud.mockResolvedValue([cloud])
  api.local.mockResolvedValue([local])
  api.subscribe.mockResolvedValue(stop)

  store.setState({
    refreshLibrary: refresh,
    invalidateLibraryUpdate: invalidate,
    invalidateLibrary: vi.fn(),
    libraryActive: false,
  })
})

afterEach(() => {
  state().resetLibraryAccount(null)
  store.setState(store.getInitialState(), true)
})

test('本地与云端任一读取失败时保留已成功的数据，再次加载恢复', async () => {
  api.cloud.mockRejectedValueOnce(Error('云端离线'))
  await state().loadUnpagedResumes()
  expect(ids()).toEqual(['local-a'])

  expect(state()).toMatchObject({
    isOnline: true,
    loading: false,
    loadError: '云端离线',
  })

  await state().loadUnpagedResumes()
  expect(ids()).toEqual(['cloud', 'local-a'])
  expect(state().loadError).toBeNull()
  api.user.mockResolvedValueOnce(null)
  await state().loadUnpagedResumes()
  expect(ids()).toEqual(['local-a'])
  expect(api.cloud).toHaveBeenCalledTimes(2)
})

test('换号再切回时旧账户读取不触发查询，也不能清掉新列表', async () => {
  const read = state().loadUnpagedResumes()

  state().resetLibraryAccount('another')
  state().resetLibraryAccount('owner')
  await read
  expect(api.local).not.toHaveBeenCalled()
  api.user.mockRejectedValueOnce(Error('身份读取失败'))
  await state().loadUnpagedResumes()
  expect(state()).toMatchObject({ loading: false, loadError: '身份读取失败' })
})

test('添加和修改本地简历时两份列表保持同步，重复添加不改变位置', () => {
  state().addResume(local)
  state().addResume(local)

  state().updateResume('local-a', {
    display_name: '修改',
    description: '开发',
    updated_at: 'v2',
  })

  expect(ids()).toEqual(['local-a'])
  expect(state().offlineResumes).toEqual(state().resumes)

  expect(state().offlineResumes[0]).toMatchObject({
    display_name: '修改',
    updated_at: 'v2',
  })

  expect(invalidate).toHaveBeenCalledWith('local-a', 'v2')
})

test('未分页列表按 id 合并增改，远端删除重读云端并保留本地项', async () => {
  await state().loadUnpagedResumes()

  const unsubscribe = state().setupRealtimeSubscription()
  const notify = api.subscribe.mock.calls[0][0]

  for (let i = 0; i < 2; i++)
    notify({ eventType: 'INSERT', new: { ...cloud, resume_id: 'new' } })
  expect(ids()).toEqual(['new', 'cloud', 'local-a'])
  notify({ eventType: 'UPDATE', new: { ...cloud, display_name: '外部修改' } })
  expect(state().resumes[1].display_name).toBe('外部修改')
  notify({ eventType: 'DELETE', old: { resume_id: 'new' } })
  await vi.waitFor(() => expect(ids()).toEqual(['cloud', 'local-a']))
  unsubscribe()
  unsubscribe()
  notify({ eventType: 'INSERT', new: { ...cloud, resume_id: 'late' } })
  expect(ids()).not.toContain('late')
  expect(stop).toHaveBeenCalledOnce()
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

test.each(['云端', '本地'])(
  '初次读取%s先到时可用，随后合并最新列表',
  async (first) => {
    const next = deferred<unknown>()
    const cloudFirst = first === '云端'

    if (cloudFirst) api.local.mockReturnValueOnce(next.promise)
    else api.cloud.mockReturnValueOnce(next.promise)

    const read = state().loadUnpagedResumes()

    await vi.waitFor(() =>
      expect(ids()).toEqual(cloudFirst ? ['cloud'] : ['local-a']),
    )

    if (cloudFirst) {
      state().updateResume('cloud', {
        display_name: '新名称',
        description: '说明',
      })
    } else state().addResume({ ...local, resume_id: 'local-b' })

    next.resolve(cloudFirst ? [local] : [cloud])
    await read

    expect(ids()).toEqual(
      cloudFirst ? ['cloud', 'local-a'] : ['cloud', 'local-b', 'local-a'],
    )

    expect(state().resumes[0]).toMatchObject({
      display_name: cloudFirst ? '新名称' : cloud.display_name,
      isOffline: false,
    })

    expect(state().resumes.slice(1)).toEqual(state().offlineResumes)
    expect(api.local).toHaveBeenCalledOnce()
    expect(api.cloud).toHaveBeenCalledOnce()
  },
)

test('本地读取失败仅报告当前请求的错误，仍展示云端稿并可恢复', async () => {
  api.local.mockRejectedValueOnce(Error('本地暂不可用'))
  await state().loadUnpagedResumes()
  expect(ids()).toEqual(['cloud'])
  expect(state().loadError).toBe('本地暂不可用')
  await state().loadUnpagedResumes()
  expect(ids()).toEqual(['cloud', 'local-a'])
  expect(state().loadError).toBeNull()
})

function externalDelete(two = false) {
  const old = { ...local, resume_id: 'old', isOffline: false }
  const second = { ...old, resume_id: 'cloud' }

  store.setState({ resumes: two ? [old, second, local] : [old, local] })

  const stop = state().setupRealtimeSubscription()

  const remove = (id = 'old') =>
    api.subscribe.mock.calls[0][0]({
      eventType: 'DELETE',
      old: { resume_id: id },
    })

  remove()

  return { stop, remove }
}

test.each(['退订', '切号', '切号并退订'])(
  '外部删除等待加载查询分包时%s，不再读取或通知',
  async (action) => {
    const { stop } = externalDelete()

    if (action.startsWith('切号')) state().resetLibraryAccount('next')
    if (action.endsWith('退订')) {
      stop()
      expect(toast.dismiss).toHaveBeenCalledExactlyOnceWith('notice')
    }

    await vi.dynamicImportSettled()
    expect(api.cloud).not.toHaveBeenCalled()
    expect(toast.dismiss).toHaveBeenCalledWith('notice')
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()

    stop()
    expect(toast.dismiss).toHaveBeenCalledOnce()
  },
)

test.each(['退订成功', '退订失败', '切号成功', '切号失败'])(
  '外部删除后重读尚未返回时取消，忽略迟到结果和提示（%s）',
  async (mode) => {
    const read = deferred<unknown>()

    api.cloud.mockReturnValueOnce(read.promise)

    const { stop } = externalDelete()

    await vi.waitFor(() => expect(api.cloud).toHaveBeenCalledOnce())

    if (mode.startsWith('退订')) {
      stop()
      expect(toast.dismiss).toHaveBeenCalledExactlyOnceWith('notice')
    } else state().resetLibraryAccount('next')

    if (mode.endsWith('成功')) read.resolve([cloud])
    else read.reject(Error('离线'))

    await vi.dynamicImportSettled()
    expect(toast.dismiss).toHaveBeenCalledWith('notice')
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
    expect(ids()).toEqual(mode.startsWith('切号') ? [] : ['old', 'local-a'])

    if (mode.startsWith('切号')) stop()
  },
)

test('同一订阅的后一次外部删除先读回，旧结果不恢复已删除记录', async () => {
  const old = deferred<unknown>()

  api.cloud.mockReturnValueOnce(old.promise).mockResolvedValueOnce([])

  const { stop, remove } = externalDelete(true)

  await vi.waitFor(() => expect(api.cloud).toHaveBeenCalledOnce())
  remove('cloud')
  await vi.waitFor(() => expect(ids()).toEqual(['local-a']))
  old.resolve([cloud])
  await vi.dynamicImportSettled()
  expect(ids()).toEqual(['local-a'])
  expect(toast.success).toHaveBeenCalledOnce()
  stop()
})

test('外部删除重读失败保留列表，后续通知可以恢复', async () => {
  api.cloud.mockRejectedValueOnce(Error('断线'))

  const { stop, remove } = externalDelete()

  await vi.waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
  expect(ids()).toEqual(['old', 'local-a'])
  remove()
  await vi.waitFor(() => expect(ids()).toEqual(['cloud', 'local-a']))
  expect(toast.success).toHaveBeenCalledOnce()
  expect(api.local).not.toHaveBeenCalled()
  stop()
})

test('分页初始化确认换号时清空旧列表，已发出的未分页请求不能再写回', async () => {
  const read = deferred<unknown>()

  api.cloud.mockReturnValueOnce(read.promise)

  const pending = state().loadUnpagedResumes()

  await vi.waitFor(() => expect(api.cloud).toHaveBeenCalledOnce())
  expect(ids()).toEqual(['local-a'])

  state().resetLibraryAccount('next')
  read.resolve([cloud])
  await pending
  expect(ids()).toEqual([])

  expect(state()).toMatchObject({
    accountId: 'next',
    libraryAccountId: 'next',
    loading: true,
  })
})

test('未分页删除无 ID、不在列表或本地回声时均跳过重读，不提前释放写锁', async () => {
  store.setState({
    resumes: [{ ...local, resume_id: 'mine', isOffline: false }],
    _localDeletingIds: new Set(['mine']),
  })

  const stop = state().setupRealtimeSubscription()
  const notify = api.subscribe.mock.calls[0][0]

  for (const id of [undefined, 'other', 'mine'])
    notify({ eventType: 'DELETE', old: { resume_id: id } })
  await vi.dynamicImportSettled()
  expect(state()._localDeletingIds).toEqual(new Set(['mine']))
  expect(api.cloud).not.toHaveBeenCalled()
  expect(toast.loading).not.toHaveBeenCalled()
  expect(ids()).toEqual(['mine'])
  stop()
})

test.each(['INSERT', 'UPDATE'])(
  '外部删除重读期间收到 %s，合并后重读一次并保留新变更',
  async (kind) => {
    const hold = deferred<unknown>()

    const latest = {
      ...cloud,
      resume_id: kind === 'INSERT' ? 'new' : 'cloud',
      display_name: '最新名称',
    }

    const after = kind === 'INSERT' ? [latest, cloud] : [latest]

    api.cloud.mockReturnValueOnce(hold.promise).mockResolvedValueOnce(after)

    const { stop } = externalDelete(true)

    await vi.waitFor(() => expect(api.cloud).toHaveBeenCalledOnce())

    const notify = api.subscribe.mock.calls[0][0]

    notify({ eventType: kind, new: latest })

    expect(
      state().resumes.some((item) => item.display_name === '最新名称'),
    ).toBe(true)

    hold.resolve([cloud])

    await vi.waitFor(() =>
      expect(ids()).toEqual([
        ...after.map((item) => item.resume_id),
        'local-a',
      ]),
    )

    expect(state().resumes[0].display_name).toBe('最新名称')
    expect(api.cloud).toHaveBeenCalledTimes(2)
    stop()
  },
)

test('本地初载尚未返回时同步成功，旧快照不会复活来源，缺失行也从候选和未分页列表移除', async () => {
  const pending = deferred<unknown>()
  const missing = { ...local, resume_id: 'local-missing' }
  const keep = { ...local, resume_id: 'local-keep' }

  api.local.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([keep])

  const loading = state().loadUnpagedResumes()

  await vi.waitFor(() => expect(api.local).toHaveBeenCalledOnce())

  const rows = [local, missing, keep]

  store.setState({
    showSyncDialog: true,
    resumes: [...state().resumes, ...rows],
    offlineResumes: rows,
    libraryItems: rows,
  })

  state().removeSyncedResumes(['local-a'], ['local-missing'])
  expect(state().offlineResumes).toEqual([keep])
  expect(state().libraryItems).toEqual([keep])
  expect(ids()).toEqual(['cloud', 'local-keep'])
  pending.resolve(rows)
  await loading
  expect(ids()).toEqual(['cloud', 'local-keep'])
  expect(api.local).toHaveBeenCalledTimes(2)
  state().removeSyncedResumes([], ['local-keep'])
  expect(state().showSyncDialog).toBe(true)
  expect(state().offlineResumes).toEqual([])
  expect(ids()).toEqual(['cloud'])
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

test('同侧持续变化时补读有界，保留已到的增量且允许用户再次触发', async () => {
  const first = deferred<unknown>()
  const second = deferred<unknown>()

  api.cloud
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)

  const { stop, remove } = externalDelete()
  const notify = api.subscribe.mock.calls[0][0]

  await vi.waitFor(() => expect(api.cloud).toHaveBeenCalledOnce())
  notify({ eventType: 'INSERT', new: cloud })
  first.resolve([])
  await vi.waitFor(() => expect(api.cloud).toHaveBeenCalledTimes(2))
  notify({ eventType: 'UPDATE', new: { ...cloud, display_name: '继续修改' } })
  second.resolve([cloud])
  await vi.waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
  expect(api.cloud).toHaveBeenCalledTimes(2)
  expect(state().resumes[0].display_name).toBe('继续修改')
  api.cloud.mockResolvedValueOnce([{ ...cloud, display_name: '继续修改' }])
  remove()
  await vi.waitFor(() => expect(ids()).toEqual(['cloud', 'local-a']))
  stop()
})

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

test.each(['UPDATE', 'DELETE'])(
  '未分页首次加载的行尚不可见时收到 %s，旧快照不能把旧标题或已删除行放回来',
  async (kind) => {
    const initial = deferred<unknown>()
    const latest = { ...cloud, display_name: '已更新' }

    api.cloud
      .mockReturnValueOnce(initial.promise)
      .mockResolvedValueOnce(kind === 'UPDATE' ? [latest] : [])

    const stop = state().setupRealtimeSubscription()
    const request = state().loadUnpagedResumes()

    await vi.waitFor(() => expect(api.cloud).toHaveBeenCalledOnce())

    const notify = api.subscribe.mock.calls[0][0]

    notify({ eventType: kind, old: cloud, new: latest })
    initial.resolve([cloud])
    await request

    expect(
      state()
        .resumes.filter((item) => !item.isOffline)
        .map((item) => item.display_name),
    ).toEqual(kind === 'UPDATE' ? ['已更新'] : [])

    expect(api.cloud).toHaveBeenCalledTimes(2)
    stop()
  },
)
