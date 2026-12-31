// @vitest-environment jsdom
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { readDashboardCards, rememberDashboardCards } from '../recent-cards'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { projectWorkspaceChanges } from '@/app/runtime/workspace/project-changes'
import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { getDashboardCloudResumes } from '@/modules/workspace/adapters/dashboard-cards'
import { jobPanels, useDashboardResumes } from '../store'
import useUserStore from '@/modules/identity/store'

vi.mock('@/modules/workspace/adapters/dashboard-cards', () => ({
  getDashboardCloudResumes: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/indexeddb/dashboard', () => ({
  getDashboardOfflineResumes: async () => ({ items: [], total: 0 }),
}))

vi.mock('../hooks/dashboard-insights/resources', () => ({
  loadDashboardInsights: vi.fn(),
}))

vi.mock('../components/insight-cards/job-panels', () => ({
  ActivityChart: () => null,
  JobPriorities: () => null,
  AtsTrendCard: () => null,
  FunnelCard: () => null,
}))

const key = 'gresume:recent-cards:v1'
const owner = '00000000-0000-4000-8000-000000000001'

const card = {
  resume_id: '00000000-0000-4000-8000-000000000002',
  display_name: '初版',
  type: 'default',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-03T00:00:00Z',
  parent_resume_id: null,
  isOffline: false,
} as const

const response = { items: [card], total: 1 }
const api = vi.mocked(getDashboardCloudResumes)

function useDashboard() {
  const owner = useUserStore((s) => s.currentUser?.id ?? null)
  const ready = useUserStore((s) => s.authStatus !== 'unknown')

  return useDashboardResumes(owner, ready)
}

const setUser = useUserStore.getState().setCurrentUser

const user = (id = owner) => ({
  id,
  aud: 'authenticated',
  created_at: '2026-01-01',
  app_metadata: {},
  user_metadata: {},
})

const seed = (items: unknown[] = [card], at = Date.now()) =>
  localStorage.setItem(key, JSON.stringify({ owner, at, items }))

beforeEach(() => {
  localStorage.clear()
  useUserStore.setState(useUserStore.getInitialState())
  client.clear()
  api.mockReset().mockResolvedValue(response)

  return projectWorkspaceChanges()
})

afterEach(() => {
  cleanup()
  setUser(null)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('身份未知时不复用，确认本人后先展示摘要，不把摘要当总数或空库', async () => {
  seed()

  const { result } = renderHook(useDashboard)

  expect(result.current.cloudState.items).toEqual([])
  expect(api).not.toHaveBeenCalled()

  api.mockResolvedValue({
    items: [{ ...card, display_name: '新标题' }],
    total: 12,
  })

  act(() => setUser(user()))

  expect(result.current.cloudState).toMatchObject({
    items: [card],
    hasLoaded: false,
    loading: true,
  })

  await waitFor(() => expect(result.current.cloudState.total).toBe(12))
  expect(api).toHaveBeenCalledOnce()
  expect(result.current.cloudState.items[0].display_name).toBe('新标题')
  expect(result.current.cloudState.total).toBe(12)
  expect(localStorage.getItem(key)).toContain('新标题')
})

test('只保存两张摘要，限制字段，读取时丢弃超过五分钟的摘要', async () => {
  vi.useFakeTimers()

  const extra = { ...card, description: '私人内容', linked_jd_text: '岗位原文' }

  rememberDashboardCards(owner, [extra, { ...card, resume_id: owner }])

  const raw = localStorage.getItem(key)

  expect(raw).toContain('初版')
  expect(raw).not.toMatch(/私人内容|岗位原文|total|description/)
  expect(JSON.parse(raw!).items).toHaveLength(2)
  expect(vi.getTimerCount()).toBe(0)
  vi.advanceTimersByTime(300000)
  expect(readDashboardCards(owner)).toEqual([])
  expect(localStorage.getItem(key)).toBeNull()
})

test('跨页删除后不展示旧摘要，其他账号不能复用', async () => {
  setUser(user())

  const old = renderHook(useDashboard)

  await waitFor(() => expect(old.result.current.cloudState.total).toBe(1))
  old.unmount()
  notifyResumeReadChanged(card.resume_id)
  expect(localStorage.getItem(key)).toBeNull()
  api.mockResolvedValue({ items: [], total: 0 })

  const page = renderHook(useDashboard)

  expect(page.result.current.cloudState.items).toEqual([])

  await waitFor(() =>
    expect(page.result.current.cloudState.hasLoaded).toBe(true),
  )

  expect(page.result.current.cloudState.total).toBe(0)
  page.unmount()
  seed()
  expect(readDashboardCards('other')).toEqual([])
  expect(localStorage.getItem(key)).toBeNull()
})

test.each(['过期', '未来', '异常', '离线ID', '外部账号', '缓存损坏'])(
  '忽略%s摘要，仍向服务器请求',
  async (mode) => {
    seed(
      [
        {
          ...card,
          resume_id: mode === '离线ID' ? 'local-draft' : card.resume_id,
          updated_at: mode === '异常' ? 'bad' : card.updated_at,
        },
      ],
      Date.now() + (mode === '过期' ? -300000 : mode === '未来' ? 300000 : 0),
    )

    if (mode === '缓存损坏') localStorage.setItem(key, '{')

    setUser(user(mode === '外部账号' ? 'other' : owner))

    const { result } = renderHook(useDashboard)

    expect(result.current.cloudState.items).toEqual([])
    await waitFor(() => expect(result.current.cloudState.items).toEqual([card]))
  },
)

test.each(['denied', 'unavailable'])(
  '刷新失败按权限决定是否保留摘要，可单独重试云端（%s）',
  async (reason) => {
    seed()

    api.mockRejectedValueOnce(
      reason === 'denied'
        ? new WorkspaceReadError('denied', null)
        : Error('离线'),
    )

    setUser(user())

    const { result } = renderHook(useDashboard)

    expect(result.current.cloudState.items).toEqual([card])
    await waitFor(() => expect(result.current.cloudState.error).toBeTruthy())

    expect(
      client.getQueryState(['dashboard-resumes', 'cloud', owner])?.status,
    ).toBe('error')

    expect(result.current.cloudState.items).toEqual(
      reason === 'denied' ? [] : [card],
    )

    if (reason === 'denied') expect(localStorage.getItem(key)).toBeNull()

    await result.current.retrySource('cloud')
    await waitFor(() => expect(result.current.cloudState.error).toBeNull())
    expect(result.current.cloudState.items).toEqual([card])
  },
)

test('已加载后失去权限，离线重试也不显示旧摘要或旧总数', async () => {
  setUser(user())

  const { result } = renderHook(useDashboard)

  await waitFor(() => expect(result.current.cloudState.total).toBe(1))

  api
    .mockRejectedValueOnce(new WorkspaceReadError('denied', null))
    .mockRejectedValueOnce(Error('离线'))

  for (let i = 0; i < 2; i++) {
    await act(async () => {
      await result.current.retrySource('cloud')
    })

    await waitFor(() =>
      expect(result.current.cloudState).toMatchObject({
        items: [],
        total: 0,
        hasLoaded: false,
        error: '云端简历加载失败',
      }),
    )
  }
})

test('保存后正在展示的工作台刷新标题，临时存储不可用也不阻塞列表', async () => {
  setUser(user())

  for (const method of ['getItem', 'setItem'] as const)
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw Error()
    })

  const { result } = renderHook(useDashboard)

  await waitFor(() => expect(result.current.cloudState.items).toEqual([card]))

  api.mockResolvedValue({
    items: [{ ...card, display_name: '保存后的标题' }],
    total: 1,
  })

  notifyResumeReadChanged(card.resume_id)

  await waitFor(() =>
    expect(result.current.cloudState.items[0]?.display_name).toBe(
      '保存后的标题',
    ),
  )

  expect(api).toHaveBeenCalledTimes(2)
})

test('同账号有卡片时提前准备本周活动，不预取未选中的岗位分布', () => {
  const chart = vi.spyOn(jobPanels.ActivityChart, 'load')
  const funnel = vi.spyOn(jobPanels.FunnelCard, 'load')

  seed()
  setUser(user())
  renderHook(useDashboard)
  expect(chart).toHaveBeenCalledOnce()
  expect(funnel).not.toHaveBeenCalled()
})
