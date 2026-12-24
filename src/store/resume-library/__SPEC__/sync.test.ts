// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import store from '../state'

const api = vi.hoisted(() => ({
  subscribe: vi.fn(),
  user: vi.fn(),
  cloud: vi.fn(),
  local: vi.fn(),
  sync: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/supabase/config', () => ({
  subscribeToResumeConfigUpdates: api.subscribe,
}))

vi.mock('@/composition/identity/session', () => ({
  getCurrentUser: api.user,
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/sync', () => ({
  getAllResumesFromUser: api.cloud,
}))

vi.mock('@/composition/library/local-documents', () => ({
  getAllOfflineResumes: api.local,
  getOfflineResumeById: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/offline-transfer', () => ({
  syncOfflineResumesToCloud: api.sync,
}))

vi.mock('sonner', () => ({
  toast: {
    promise: (work: () => Promise<void>) => work(),
    success: vi.fn(),
    warning: vi.fn(),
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
  api.sync.mockResolvedValue({ success: 1, successIds: ['local-a'], failed: 0 })

  store.setState({
    refreshLibrary: refresh,
    invalidateLibraryUpdate: invalidate,
    invalidateLibrary: vi.fn(),
    libraryActive: false,
  })
})

afterEach(() => {
  state().cancelLoad()
  store.setState(store.getInitialState(), true)
})

test('本地与云端任一读取失败时保留已成功的数据，再次加载恢复', async () => {
  api.cloud.mockRejectedValueOnce(Error('云端离线'))
  await state().loadResumes()
  expect(ids()).toEqual(['local-a'])

  expect(state()).toMatchObject({
    isOnline: true,
    loading: false,
    loadError: '云端离线',
  })

  await state().loadResumes()
  expect(ids()).toEqual(['cloud', 'local-a'])
  expect(state().loadError).toBeNull()
  api.user.mockResolvedValueOnce(null)
  await state().loadResumes()
  expect(ids()).toEqual(['local-a'])
  expect(api.cloud).toHaveBeenCalledTimes(2)
})

test('取消中的账户读取不触发查询，也不能清掉新列表', async () => {
  const read = state().loadResumes()

  state().cancelLoad()
  await read
  expect(api.local).not.toHaveBeenCalled()
  api.user.mockRejectedValueOnce(Error('身份读取失败'))
  await state().loadResumes()
  expect(state()).toMatchObject({ loading: false, loadError: '身份读取失败' })
})

test('添加和修改本地简历时两份列表保持同步，重复添加不改变位置', () => {
  state().addResume(local)
  state().addResume(local)

  const updates = {
    display_name: '修改',
    description: '开发',
    updated_at: 'v2',
  }

  state().updateResume('local-a', updates)

  expect(ids()).toEqual(['local-a'])
  expect(state().offlineResumes).toEqual(state().resumes)
  expect(state().offlineResumes[0].display_name).toBe('修改')
  expect(invalidate).toHaveBeenCalledWith('local-a', 'v2')
})

test('部分同步成功仅移除成功项，云端重新读取后合并余下的本地项', async () => {
  api.local.mockResolvedValue([local, { ...local, resume_id: 'local-b' }])
  await state().loadResumes()
  store.setState({ showSyncDialog: true })

  api.sync.mockResolvedValueOnce({
    success: 1,
    successIds: ['local-a'],
    failed: 1,
  })

  const pending = state().syncResumes(['local-a', 'local-b'])

  expect(state().syncingIds).toEqual(new Set(['local-a', 'local-b']))
  await pending
  expect(ids()).toEqual(['cloud', 'local-b'])
  expect(state().offlineResumes.map((r) => r.resume_id)).toEqual(['local-b'])
  expect(state()).toMatchObject({ isSyncing: false, showSyncDialog: true })
  expect(toast.success).toHaveBeenCalledOnce()
  expect(toast.error).toHaveBeenCalledOnce()
})

test('同步失败保留原件，重试成功只刷新活跃的分页视图', async () => {
  await state().loadResumes()
  store.setState({ showSyncDialog: true, libraryActive: true })
  api.sync.mockRejectedValueOnce(Error('网络断开'))
  await state().syncResumes(['local-a'])
  expect(state().offlineResumes).toHaveLength(1)
  expect(state().isSyncing).toBe(false)
  await state().syncResumes(['local-a'])
  expect(state().showSyncDialog).toBe(false)
  expect(state().offlineResumes).toEqual([])
  expect(refresh).toHaveBeenCalledOnce()
  expect(api.cloud).toHaveBeenCalledOnce()
})

test('仅确认上传但本地清理未完成时刷新云端，保留原件与同步入口', async () => {
  await state().loadResumes()
  store.setState({ showSyncDialog: true, libraryActive: true })

  api.sync.mockResolvedValueOnce({
    success: 0,
    successIds: [],
    failed: 0,
    cleanupPending: 1,
    unconfirmed: 0,
    conflicts: 0,
  })

  await state().syncResumes(['local-a'])
  expect(state().offlineResumes).toHaveLength(1)
  expect(state().showSyncDialog).toBe(true)
  expect(refresh).toHaveBeenCalledOnce()

  expect(toast.warning).toHaveBeenCalledWith(
    expect.stringContaining('已上传，本地副本未清理'),
  )

  expect(toast.success).not.toHaveBeenCalled()
})

test('派生稿仍在生成时保留同步入口，告知用户生成完成后再试', async () => {
  await state().loadResumes()
  store.setState({ showSyncDialog: true, libraryActive: true })

  api.sync.mockResolvedValueOnce({
    success: 0,
    successIds: [],
    deferred: 1,
    failed: 0,
    cleanupPending: 0,
    unconfirmed: 0,
    conflicts: 0,
  })

  await state().syncResumes(['local-a'])
  expect(state().offlineResumes).toHaveLength(1)
  expect(state().showSyncDialog).toBe(true)

  expect(toast.warning).toHaveBeenCalledWith(
    expect.stringContaining('仍在生成'),
  )

  expect(toast.success).not.toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
})

test('同步期间切号，迟到的完成通知不能刷新新账号', async () => {
  store.setState({ libraryActive: true })

  api.sync.mockImplementationOnce(async () => {
    state().resetLibraryAccount('another')

    return { success: 1, successIds: ['local-a'], failed: 0 }
  })

  await state().syncResumes(['local-a'])
  expect(refresh).not.toHaveBeenCalled()
  expect(toast.success).not.toHaveBeenCalled()
})

test('未分页列表按 id 合并增改，远端删除重读云端并保留本地项', async () => {
  await state().loadResumes()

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
  notify({ eventType: 'INSERT', new: { ...cloud, resume_id: 'late' } })
  expect(ids()).not.toContain('late')
  expect(stop).toHaveBeenCalledOnce()
})

test('分页列表忽略本次删除的回声，外部更新按实际版本失效，离开后解除迟到订阅', async () => {
  store.setState({ libraryActive: true, _localDeletingIds: new Set(['mine']) })

  const unsubscribe = state().setupRealtimeSubscription()
  const notify = api.subscribe.mock.calls[0][0]

  notify({ eventType: 'DELETE', old: { resume_id: 'mine' } })
  expect(refresh).not.toHaveBeenCalled()
  expect(state()._localDeletingIds.size).toBe(0)
  notify({ eventType: 'UPDATE', new: cloud })
  expect(invalidate).toHaveBeenCalledWith('cloud', 'v1')
  notify({ eventType: 'DELETE', old: { resume_id: 'other' } })
  expect(refresh).toHaveBeenCalledOnce()
  unsubscribe()
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce())
})
