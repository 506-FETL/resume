import { beforeEach, expect, test, vi } from 'vitest'
import { buildUserContext } from '@/flows/assistant/user-context'
import {
  readResumeOverview,
  readJobOverview,
} from '@/modules/assistant/adapters/account-overview'

const api = vi.hoisted(() => ({
  limit: vi.fn(),
  rpc: vi.fn(),
  getUser: vi.fn(),
  offline: vi.fn(),
  count: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: api.limit,
    rpc: api.rpc,
  },
}))

vi.mock('@/modules/identity/adapters/supabase', () => ({
  getCurrentUser: api.getUser,
}))

vi.mock('@/modules/resume/adapters/indexeddb/storage/database', () => ({
  getDB: async () => ({ count: api.count }),
}))

vi.mock('@/modules/resume/adapters/indexeddb/queries', () => ({
  getOfflineResumeSummaries: api.offline,
}))

vi.mock('@/flows/assistant/active-resume', () => ({
  resolveActiveResumeId: () => 'active',
}))

const record = { resume_id: '1', display_name: '个人', type: 'default' }

beforeEach(() => {
  vi.clearAllMocks()

  api.getUser.mockResolvedValue({
    id: 'owner',
    user_metadata: { full_name: '示例' },
  })

  api.count.mockResolvedValue(3)
  api.limit.mockResolvedValue({ data: [record], count: 4 })
  api.offline.mockResolvedValue([{ ...record, resume_id: 'local' }])
  api.rpc.mockResolvedValue({ data: { total: 5, statuses: { offer: 1 } } })
})

test('上下文按总数报告，只读取剩余名额的本地摘要，姓名和材料留在数据区', async () => {
  const result = await buildUserContext()

  expect(result.data).toMatchObject({
    name: '示例',
    activeResumeId: 'active',
    jobs: { total: 5 },
    resumes: {
      total: 7,
      items: [
        { storage: 'cloud', id: '1' },
        { storage: 'local', id: 'local' },
      ],
    },
  })

  expect(api.limit).toHaveBeenCalledWith(10)
  expect(api.offline).toHaveBeenCalledWith(9)
  expect(result.instructions).toContain('简历')

  expect(api.rpc).toHaveBeenCalledWith('get_assistant_job_counts', {
    p_owner_id: 'owner',
  })
})

test('单项读取失败不伪造空结果，不影响其他区域', async () => {
  api.rpc.mockResolvedValue({ error: Error('offline') })

  expect((await buildUserContext()).data).toMatchObject({
    jobs: { unavailable: true },
    resumes: { total: 7 },
  })

  api.limit.mockResolvedValue({ count: null })
  await expect(readResumeOverview('owner')).rejects.toThrow(/数量/)
  api.limit.mockResolvedValue({ error: Error('offline') })
  await expect(readResumeOverview('owner')).rejects.toThrow('offline')
})

test('未登录只统计本地简历', async () => {
  expect(await readResumeOverview(null)).toMatchObject({ total: 3 })
  await expect(readJobOverview(null)).rejects.toThrow(/登录/)
  expect(api.rpc).not.toHaveBeenCalled()
  expect(api.limit).not.toHaveBeenCalled()
})
