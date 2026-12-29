// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { toast } from 'sonner'
import store from '@/store/resume-library'
import { syncResumes } from '../sync'
import { deferred } from '../../../../../../tests/support/vitest/deferred'

const api = vi.hoisted(() => ({
  user: vi.fn(),
  cloud: vi.fn(),
  local: vi.fn(),
  sync: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/session', () => ({
  readSessionUser: api.user,
}))

vi.mock('@/modules/resume/adapters/supabase/catalog/sync', () => ({
  getAllResumesFromUser: api.cloud,
}))

vi.mock('@/modules/library/adapters/local-documents', () => ({
  getAllOfflineResumes: api.local,
  getOfflineResumeById: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/migration', () => ({
  syncOfflineResumesToCloud: api.sync,
}))

vi.mock('sonner', () => ({
  toast: {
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

const synced = [{ id: 'local-a', status: 'synced', targetId: 'remote-a' }]

beforeEach(() => {
  vi.resetAllMocks()
  api.user.mockResolvedValue({ id: 'owner' })
  api.cloud.mockResolvedValue([cloud])
  api.local.mockResolvedValue([local])
  api.sync.mockResolvedValue(synced)

  store.setState({
    refreshLibrary: refresh,
    libraryAccountId: 'owner',
    libraryActive: false,
  })
})

afterEach(() => {
  state().resetLibraryAccount(null)
  store.setState(store.getInitialState(), true)
})

test('部分同步成功仅移除成功项，云端重新读取后合并余下的本地项', async () => {
  api.local.mockResolvedValue([local, { ...local, resume_id: 'local-b' }])
  await state().loadUnpagedResumes()
  store.setState({ showSyncDialog: true })

  api.sync.mockResolvedValueOnce([
    ...synced,
    { id: 'local-b', status: 'failed', message: '读取失败' },
  ])

  const pending = syncResumes(['local-a', 'local-b'])

  expect(state().syncingIds).toEqual(new Set(['local-a', 'local-b']))
  await pending
  expect(ids()).toEqual(['cloud', 'local-b'])
  expect(state().offlineResumes.map((r) => r.resume_id)).toEqual(['local-b'])
  expect(state()).toMatchObject({ isSyncing: false, showSyncDialog: true })
  expect(toast.success).toHaveBeenCalledOnce()
  expect(toast.error).toHaveBeenCalledOnce()
})

test('同步失败保留原件，重试成功只刷新活跃的分页视图', async () => {
  await state().loadUnpagedResumes()
  store.setState({ showSyncDialog: true, libraryActive: true })
  api.sync.mockRejectedValueOnce(Error('网络断开'))
  await syncResumes(['local-a'])
  expect(state().offlineResumes).toHaveLength(1)
  expect(state().isSyncing).toBe(false)
  await syncResumes(['local-a'])
  expect(state().showSyncDialog).toBe(false)
  expect(state().offlineResumes).toEqual([])
  expect(refresh).toHaveBeenCalledOnce()
  expect(api.cloud).toHaveBeenCalledOnce()
})

test('仅确认上传但本地清理未完成时刷新云端，保留原件与同步入口', async () => {
  await state().loadUnpagedResumes()
  store.setState({ showSyncDialog: true, libraryActive: true })

  api.sync.mockResolvedValueOnce([
    {
      id: 'local-a',
      status: 'cleanup-pending',
      targetId: 'remote-a',
      message: '等待清理',
    },
  ])

  await syncResumes(['local-a'])
  expect(state().offlineResumes).toHaveLength(1)
  expect(state().showSyncDialog).toBe(true)
  expect(refresh).toHaveBeenCalledOnce()

  expect(toast.warning).toHaveBeenCalledWith(
    expect.stringContaining('已上传，请核对本地副本和检查记录后重试'),
  )

  expect(toast.success).not.toHaveBeenCalled()
})

test('派生稿仍在生成时保留同步入口，告知用户生成完成后再试', async () => {
  await state().loadUnpagedResumes()
  store.setState({ showSyncDialog: true, libraryActive: true })

  api.sync.mockResolvedValueOnce([{ id: 'local-a', status: 'deferred' }])

  await syncResumes(['local-a'])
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

    return synced
  })

  await syncResumes(['local-a'])
  expect(refresh).not.toHaveBeenCalled()
  expect(toast.success).not.toHaveBeenCalled()
})

test('七种逐项结果同批返回，只有确认成功项移除并合并为一次分页刷新', async () => {
  const items = [
    ...synced,
    { id: 'local-b', status: 'failed', message: '未完成' },
    { id: 'local-c', status: 'deferred' },
    { id: 'local-d', status: 'missing' },
    {
      id: 'local-e',
      status: 'cleanup-pending',
      targetId: 'e',
      message: '检查记录未复制',
    },
    { id: 'local-f', status: 'conflict', targetId: 'f', message: '冲突' },
    { id: 'local-g', status: 'unconfirmed', targetId: 'g', message: '未知' },
  ]

  const selected = items.map(({ id }) => id)
  const records = selected.map((id) => ({ ...local, resume_id: id }))

  store.setState({
    libraryActive: true,
    showSyncDialog: true,
    offlineResumes: records,
    libraryItems: records,
  })

  api.sync.mockResolvedValueOnce(items)

  const issues = await syncResumes(selected)

  expect(issues).toEqual(
    new Map([
      ['local-b', expect.stringContaining('未能上传')],
      ['local-c', expect.stringContaining('仍在生成')],
      ['local-e', expect.stringContaining('已上传')],
      ['local-f', expect.stringContaining('内容不同')],
      ['local-g', expect.stringContaining('待核实')],
    ]),
  )

  const retained = records.filter(
    (r) => !['local-a', 'local-d'].includes(r.resume_id),
  )

  expect(state().offlineResumes).toEqual(retained)
  expect(state().libraryItems).toEqual(retained)
  expect(state()).toMatchObject({ isSyncing: false, showSyncDialog: true })
  expect(refresh).toHaveBeenCalledOnce()
  expect(api.cloud).not.toHaveBeenCalled()
  expect(toast.success).toHaveBeenCalledExactlyOnceWith('已同步 1 个简历到云端')
  expect(toast.error).toHaveBeenCalledExactlyOnceWith('1 份简历未能上传')
  expect(toast.warning).toHaveBeenCalledTimes(4)

  for (const text of ['仍在生成', '已上传', '内容不同', '待核实'])
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining(text))
})

test('迁移等待分包时切换账号，不读取正文或迁移', async () => {
  const pending = syncResumes(['local-a'])

  state().resetLibraryAccount('next')
  await pending
  expect(state()).toMatchObject({ isSyncing: false, syncingIds: new Set() })
  expect(api.sync).not.toHaveBeenCalled()
  expect(api.cloud).not.toHaveBeenCalled()
  expect(toast.error).not.toHaveBeenCalled()
})

test('未分页同步刷新中增加的本地稿按最新状态合并，刷新失败不重复上传', async () => {
  const read = deferred<unknown>()

  api.cloud.mockReturnValueOnce(read.promise)
  state().addResume(local)

  const pending = syncResumes(['local-a'])

  await vi.waitFor(() => expect(api.cloud).toHaveBeenCalledOnce())
  state().addResume({ ...local, resume_id: 'local-b' })
  read.resolve([cloud])
  await pending
  expect(ids()).toEqual(['cloud', 'local-b'])
  expect(api.local).not.toHaveBeenCalled()
  api.cloud.mockRejectedValueOnce(Error('断线'))

  api.sync.mockResolvedValueOnce([
    { id: 'local-b', status: 'synced', targetId: 'remote-b' },
  ])

  await syncResumes(['local-b'])
  expect(ids()).toEqual(['cloud'])
  expect(toast.success).toHaveBeenCalledTimes(2)

  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining('列表刷新失败'),
  )

  expect(api.sync).toHaveBeenCalledTimes(2)
})
