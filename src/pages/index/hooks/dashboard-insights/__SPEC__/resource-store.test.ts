// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import {
  useUserStore,
  type SupabaseUser,
} from '@/modules/identity/store/account'
import {
  disconnectDashboardInsights,
  loadDashboardInsights,
  useDashboardResources,
} from '../resources'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({ default: { rpc } }))

test('访客不重复读取统计，登录显示数据，退出撤下', async () => {
  const setUser = useUserStore.getState().setCurrentUser

  setUser(null)

  const { result, unmount } = renderHook(() => useDashboardResources().trend)
  const empty = result.current.data

  loadDashboardInsights(null)
  disconnectDashboardInsights(false)
  loadDashboardInsights(null)
  result.current.retry()
  expect(result.current.data).toBe(empty)
  expect(rpc).not.toHaveBeenCalled()

  const trend = [{ created_at: 'today', overall_score: 7 }]

  rpc.mockResolvedValue({ data: { trend } })

  act(() => {
    setUser({ id: 'A' } as SupabaseUser)
    loadDashboardInsights('A')
  })

  await waitFor(() => expect(result.current.data).toEqual(trend))

  act(() => {
    disconnectDashboardInsights(true)
    setUser(null)
    loadDashboardInsights(null)
  })

  expect(result.current.data).toEqual([])
  expect(result.current.hasLoaded).toBe(true)
  unmount()
})
