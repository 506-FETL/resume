// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { projectWorkspaceChanges } from '@/app/runtime/workspace/project-changes'
import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'
import { getDashboardCloudResumes } from '@/modules/workspace/adapters/dashboard-cards'
import useIndexStore, { jobPanels } from '../store'
import useUserStore from '@/modules/identity/store'

vi.mock('@/modules/workspace/adapters/dashboard-cards', () => ({
  getDashboardCloudResumes: vi.fn(),
}))

vi.mock('@/modules/resume/adapters/indexeddb/dashboard', () => ({
  getDashboardOfflineResumes: async () => ({ items: [], total: 0 }),
}))

vi.mock('@/modules/resume/adapters/indexeddb/read-model', () => ({
  isOfflineResumeStoreEmpty: async () => true,
}))

vi.mock('../hooks/dashboard-insights/resources', () => ({
  loadDashboardInsights: vi.fn(),
  disconnectDashboardInsights: vi.fn(),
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
const home = useIndexStore.getState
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
  useIndexStore.setState(useIndexStore.getInitialState())
  api.mockReset().mockResolvedValue(response)

  return projectWorkspaceChanges()
})

afterEach(() => {
  home().leavePage()
  setUser(null)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('换号和退出都清理离开账号的评论游标，不清除其他账号的记录', async () => {
  const scope = 'resume-comment-read-cursor:version:3:principal:owner:' + owner

  const thread =
    'resume-comment-thread-read-cursor:version:4:principal:user:' + owner

  const other = 'resume-comment-read-cursor:version:3:principal:owner:other'

  setUser(user())
  localStorage.setItem(scope, '4')
  localStorage.setItem(thread, '{"thread":3}')
  localStorage.setItem(other, '7')
  setUser(user('other'))

  await vi.waitFor(() => {
    expect(localStorage.getItem(scope)).toBeNull()
    expect(localStorage.getItem(thread)).toBeNull()
  })

  expect(localStorage.getItem(other)).toBe('7')
  setUser(null)
  await vi.waitFor(() => expect(localStorage.getItem(other)).toBeNull())
})

test('身份未知时不复用，确认本人后先展示摘要，不把摘要当总数或空库', async () => {
  seed()
  home().openPage()
  expect(home().cloud.items).toEqual([])
  expect(api).not.toHaveBeenCalled()

  api.mockResolvedValue({
    items: [{ ...card, display_name: '新标题' }],
    total: 12,
  })

  setUser(user())

  expect(home().cloud).toMatchObject({
    items: [card],
    hasLoaded: false,
    loading: true,
  })

  await home().retrySource('cloud')
  expect(api).toHaveBeenCalledOnce()
  expect(home().cloud.items[0].display_name).toBe('新标题')
  expect(home().cloud.total).toBe(12)
  expect(localStorage.getItem(key)).toContain('新标题')
})

test('只保存两张摘要，限制字段，五分钟后释放', async () => {
  vi.useFakeTimers()

  const extra = { ...card, description: '私人内容', linked_jd_text: '岗位原文' }

  api.mockResolvedValue({
    items: [extra, { ...card, resume_id: owner }],
    total: 17,
  })

  setUser(user())
  home().openPage()
  await home().retrySource('cloud')

  const raw = localStorage.getItem(key)

  expect(raw).toContain('初版')
  expect(raw).not.toMatch(/私人内容|岗位原文|total|description/)
  expect(JSON.parse(raw!).items).toHaveLength(2)
  vi.advanceTimersByTime(300000)
  expect(localStorage.getItem(key)).toBeNull()
})

test('跨页写入后不让已删除的简历回到工作台', async () => {
  setUser(user())
  home().openPage()
  await home().retrySource('cloud')
  home().leavePage()
  notifyResumeReadChanged(card.resume_id)
  expect(localStorage.getItem(key)).toBeNull()
  api.mockResolvedValue({ items: [], total: 0 })
  home().openPage()
  expect(home().cloud.items).toEqual([])
  await home().retrySource('cloud')
  expect(localStorage.getItem(key)).toBeNull()
})

test('账号切换和退出立即清除，A → B → A 不接收旧请求', async () => {
  let finish!: (value: typeof response) => void

  api.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve
    }),
  )

  seed()
  setUser(user())
  home().openPage()

  const pending = home().retrySource('cloud')

  setUser(user('another'))
  expect(localStorage.getItem(key)).toBeNull()
  expect(home().cloud.items).toEqual([])
  api.mockResolvedValue({ items: [], total: 0 })
  setUser(user())
  finish(response)
  await Promise.all([pending, home().retrySource('cloud')])
  expect(localStorage.getItem(key)).toBeNull()
  expect(home().cloud.items).toEqual([])
  home().leavePage()
  seed()
  setUser(null)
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
    home().openPage()
    expect(home().cloud.items).toEqual([])
    await home().retrySource('cloud')
    expect(home().cloud.items).toEqual([card])
  },
)

test('无权限时撤下摘要，单独重试云端可恢复', async () => {
  seed()
  api.mockRejectedValueOnce(new WorkspaceReadError('denied', null))
  setUser(user())
  home().openPage()
  expect(home().cloud.items).toHaveLength(1)
  await home().retrySource('cloud')
  expect(home().cloud.items).toEqual([])
  expect(localStorage.getItem(key)).toBeNull()
  expect(home().cloud.error).toBeTruthy()
  await home().retrySource('cloud')
  expect(home().cloud.items).toEqual([card])
})

test('创建后离开时不重读即将卸载的列表，返回时重新查', async () => {
  setUser(user())
  home().openPage()
  await home().retrySource('cloud')
  notifyResumeReadChanged(owner)
  home().leavePage()
  expect(api).toHaveBeenCalledOnce()
  home().openPage()
  expect(home().cloud.items).toEqual([])
  await home().retrySource('cloud')
  expect(api).toHaveBeenCalledTimes(2)
})

test('刷新遇到临时失败时保留摘要，重试成功再更新', async () => {
  seed()
  api.mockRejectedValueOnce({ status: 503 })
  setUser(user())
  home().openPage()
  await home().retrySource('cloud')
  expect(home().cloud.items).toEqual([card])
  expect(home().cloud.error).toBeTruthy()
  api.mockResolvedValue({ items: [], total: 0 })
  await home().retrySource('cloud')
  expect(home().cloud.items).toHaveLength(0)
  expect(localStorage.getItem(key)).toBeNull()
})

test('保存回执晚于工作台打开时，丢弃旧请求后恢复列表', async () => {
  setUser(user())
  home().openPage()

  const oldRead = home().retrySource('cloud')

  notifyResumeReadChanged(card.resume_id)

  api.mockResolvedValue({
    items: [{ ...card, display_name: '保存后的标题' }],
    total: 1,
  })

  await oldRead
  await vi.waitFor(() => expect(home().cloud.loading).toBe(false))
  expect(home().cloud.items[0].display_name).toBe('保存后的标题')
  expect(api).toHaveBeenCalledTimes(2)
})

test('存储不可用不阻塞列表', async () => {
  setUser(user())

  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error()
  })

  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error()
  })

  home().openPage()
  await home().retrySource('cloud')
  expect(home().cloud.items).toEqual([card])
  expect(home().cloud.error).toBeNull()
})

test('首轮已完成后收到保存回执，工作台不离页也会核对版本', async () => {
  setUser(user())
  home().openPage()
  await home().retrySource('cloud')

  api.mockResolvedValue({
    items: [{ ...card, display_name: '回执后更新' }],
    total: 1,
  })

  notifyResumeReadChanged(card.resume_id, {
    owner,
    label: {
      resume_id: card.resume_id,
      display_name: '回执后更新',
      updated_at: card.updated_at,
    },
  })

  await vi.waitFor(() =>
    expect(home().cloud.items[0]?.display_name).toBe('回执后更新'),
  )

  expect(api).toHaveBeenCalledTimes(2)
})

test('同账号有卡片时才提前准备本周活动，不主动加载未选中的岗位分布', async () => {
  const chart = vi.spyOn(jobPanels.ActivityChart, 'load')
  const funnel = vi.spyOn(jobPanels.FunnelCard, 'load')

  try {
    seed()
    setUser(user())
    home().openPage()
    expect(chart).toHaveBeenCalledOnce()
    expect(funnel).not.toHaveBeenCalled()
    await home().retrySource('cloud')
  } finally {
    chart.mockRestore()
    funnel.mockRestore()
  }
})
