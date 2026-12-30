// @vitest-environment jsdom
import QueryProvider from '@/lib/data/query-provider'
import {
  useCompanyFacts,
  useCompanyGroups,
  useCompanyMembers,
} from '@/modules/tracker/flows/use-company-reads'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  createTrackerAccountGuard,
  finishTrackerVisit,
  getTrackerAccountScope,
  isTrackerAccountScopeError,
  TrackerAccountScopeError,
} from '@/modules/tracker/store/account-scope'
import {
  acceptCompanyPolicy,
  companyJobsChanged,
  readCompanyMembers,
} from '@/modules/tracker/store/company-reads'

import user, { type SupabaseUser } from '@/modules/identity/store'
import { beforeEach } from 'vitest'

const { query } = vi.hoisted(() => ({
  query: {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    in: vi.fn(),
    range: vi.fn(),
  },
}))

function login(id: string) {
  user.getState().setCurrentUser({ id } as SupabaseUser)
}

beforeEach(() => login('A'))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { from: () => query },
}))

afterEach(() => {
  cleanup()
  user.getState().setCurrentUser(null)
  finishTrackerVisit()
  query.in.mockReset()
  query.range.mockReset()
})

test('同一公司查询去重，状态仍在流程内时仅更新成员，进入终态才重新统计', async () => {
  const facts = {
    id: 'firm',
    process_policy: 'unknown',
    company: [{ count: 2 }],
  }

  query.in
    .mockReturnThis()
    .mockReturnValueOnce(query)
    .mockResolvedValueOnce({ data: [facts] })

  query.range.mockResolvedValue({ data: [{ id: 'job' }] })

  const { result } = renderHook(
    () => ({
      first: useCompanyFacts('firm', true),
      duplicate: useCompanyFacts('firm', true),

      members: useCompanyMembers('firm', true),
      disabled: useCompanyMembers('absent', false),
    }),
    { wrapper: QueryProvider },
  )

  await waitFor(() => expect(result.current.first?.data?.active).toBe(2))
  expect(result.current.duplicate?.data).toBe(result.current.first?.data)
  expect(query.in.mock.calls[0]).toEqual(['id', ['firm']])
  expect(result.current.disabled).toBeUndefined()
  expect(result.current.members?.data).toEqual([{ id: 'job' }])
  act(() => acceptCompanyPolicy('firm', 'single_active'))

  await waitFor(() =>
    expect(result.current.first?.data?.process_policy).toBe('single_active'),
  )

  act(() => companyJobsChanged('firm', 'applied', 'interview'))
  await waitFor(() => expect(query.range).toHaveBeenCalledTimes(2))
  expect(query.in).toHaveBeenCalledTimes(2)

  query.in
    .mockReturnValueOnce(query)
    .mockResolvedValueOnce({ data: [{ ...facts, company: [] }] })

  act(() => companyJobsChanged('firm', 'interview', 'offer'))
  await waitFor(() => expect(result.current.first?.data?.active).toBe(0))
})

test('成员按 200 条分页，切换账户再返回时不能继续读取旧分页', async () => {
  const page = Array.from({ length: 200 }, (_, id) => ({ id }))

  query.range
    .mockResolvedValueOnce({ data: page })
    .mockResolvedValueOnce({ data: [{ id: 200 }] })

  expect(await readCompanyMembers('firm')).toHaveLength(201)

  expect(query.range.mock.calls).toEqual([
    [0, 199],
    [200, 399],
  ])

  const scope = getTrackerAccountScope()
  const guard = createTrackerAccountGuard(scope)

  login('A')
  guard('A')
  expect(() => guard('B')).toThrow(TrackerAccountScopeError)

  query.range.mockImplementationOnce(async () => {
    login('B')
    login('A')

    return { data: page }
  })

  await expect(readCompanyMembers('firm')).rejects.toThrow('登录状态已变更')
  expect(() => guard('A')).toThrow(TrackerAccountScopeError)
  expect(isTrackerAccountScopeError(new TrackerAccountScopeError())).toBe(true)
})

test('成员查询失败时保留失败信息，更新公司后重新查询', async () => {
  query.range
    .mockResolvedValueOnce({ error: new Error('暂时无法读取') })
    .mockResolvedValueOnce({ data: [] })

  const { result } = renderHook(() => useCompanyMembers('firm', true), {
    wrapper: QueryProvider,
  })

  await waitFor(() => expect(result.current?.error).toBe('暂时无法读取'))
  act(() => companyJobsChanged('firm'))
  await waitFor(() => expect(result.current?.data).toEqual([]))
})

test('分组列表一次查询可见公司，重复公司只读一次，缺失公司单独报错', async () => {
  query.in.mockReturnValueOnce(query).mockResolvedValueOnce({
    data: [{ id: 'firm', process_policy: 'unknown', company: [{ count: 1 }] }],
  })

  const rows = ['firm', 'absent', 'firm'].map((tracker_company_id) => ({
    tracker_company_id,
  }))

  const { result } = renderHook(() => useCompanyGroups(rows, true), {
    wrapper: QueryProvider,
  })

  await waitFor(() =>
    expect(result.current.data?.get('firm')?.data?.active).toBe(1),
  )

  expect(query.in.mock.calls[0]).toEqual(['id', ['firm', 'absent']])
  expect(result.current.data?.get('absent')?.error).toBe('未找到公司档案')
})
