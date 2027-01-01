// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import useUserStore, { type SupabaseUser } from '@/modules/identity/store'
import {
  applyAiQuotaReservation,
  refetchAiQuota,
} from '@/modules/model/store/ai-quota'
import { useAiQuota } from '../use-ai-quota'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/transport/supabase/client', () => ({ default: { rpc } }))

function quota(remaining: number) {
  return {
    plan: 'free',
    remaining,
    daily_limit: 50,
    used_today: 50 - remaining,
    unlimited: false,
    reset_at: '2027-01-01T00:00:00Z',
  }
}

function login(id?: string) {
  act(() =>
    useUserStore
      .getState()
      .setCurrentUser(id ? ({ id } as SupabaseUser) : null),
  )
}

afterEach(() => {
  cleanup()
  workspaceQueryClient.clear()
  rpc.mockReset()
  login()
})

it('同一用户多个展示位合并读取，预扣立即更新，结算后允许余额增加', async () => {
  rpc
    .mockResolvedValueOnce({ data: quota(45) })
    .mockResolvedValueOnce({ data: quota(46) })

  login('a')

  const first = renderHook(useAiQuota)
  const second = renderHook(useAiQuota)

  await waitFor(() => expect(first.result.current.quota?.remaining).toBe(45))
  login('a')
  expect(second.result.current.quota?.remaining).toBe(45)

  act(() =>
    applyAiQuotaReservation(
      { remaining: 40, dailyLimit: 50, unlimited: false, resetAt: 'next' },
      'a',
    ),
  )

  await waitFor(() =>
    expect(second.result.current.quota).toMatchObject({
      remaining: 40,
      usedToday: 10,
    }),
  )

  expect(rpc).toHaveBeenCalledOnce()
  await act(refetchAiQuota)
  await waitFor(() => expect(first.result.current.quota?.remaining).toBe(46))
  expect(rpc).toHaveBeenCalledTimes(2)
})

it('切号不显示旧额度，查询失败后可重试，退出后不请求', async () => {
  rpc
    .mockResolvedValueOnce({ data: quota(45) })
    .mockResolvedValueOnce({ error: new Error('额度暂不可用') })
    .mockResolvedValueOnce({ data: quota(12) })

  login('a')

  const view = renderHook(useAiQuota)

  await waitFor(() => expect(view.result.current.quota?.remaining).toBe(45))
  login('b')
  expect(view.result.current.quota).toBeNull()
  await waitFor(() => expect(view.result.current.error).toContain('暂不可用'))
  act(() => view.result.current.refetch())
  await waitFor(() => expect(view.result.current.quota?.remaining).toBe(12))
  login()
  expect(view.result.current.quota).toBeNull()
  expect(rpc).toHaveBeenCalledTimes(3)
})

it('无效额度不显示为零余额，刷新异常时保留上次读数', async () => {
  rpc
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: quota(15) })
    .mockResolvedValueOnce({ data: { ...quota(0), remaining: null } })

  login('a')

  const view = renderHook(useAiQuota)

  await waitFor(() => expect(view.result.current.loading).toBe(false))
  expect(view.result.current.quota).toBeNull()
  expect(view.result.current.error).toBeTruthy()
  await act(refetchAiQuota)
  await waitFor(() => expect(view.result.current.quota?.remaining).toBe(15))
  await act(refetchAiQuota)
  await waitFor(() => expect(view.result.current.error).toBeTruthy())
  expect(view.result.current.quota?.remaining).toBe(15)
})
