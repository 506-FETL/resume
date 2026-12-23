// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useAiQuota } from '../use-ai-quota'

const api = vi.hoisted(() => ({
  onAuthStateChange:
    vi.fn<
      (
        cb: (event: string, session: { user: { id: string } } | null) => void,
      ) => unknown
    >(),
  rpc: vi.fn(),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: { auth: api, rpc: api.rpc },
}))

it('首次展示订阅额度归属，同账户令牌刷新不重拉，离开组件后切换账户使缓存失效', async () => {
  api.onAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: vi.fn() } },
  })

  api.rpc
    .mockResolvedValueOnce({ data: { remaining: 45 } })
    .mockResolvedValueOnce({ data: { remaining: 12 } })

  const first = renderHook(useAiQuota)
  const second = renderHook(useAiQuota)

  expect(api.onAuthStateChange).toHaveBeenCalledOnce()

  const notify = api.onAuthStateChange.mock.calls[0][0]

  act(() => notify('INITIAL_SESSION', { user: { id: 'a' } }))
  await waitFor(() => expect(first.result.current.quota?.remaining).toBe(45))
  expect(second.result.current.quota?.remaining).toBe(45)
  act(() => notify('TOKEN_REFRESHED', { user: { id: 'a' } }))
  expect(api.rpc).toHaveBeenCalledOnce()
  first.unmount()
  second.unmount()
  act(() => notify('SIGNED_IN', { user: { id: 'b' } }))

  const third = renderHook(useAiQuota)

  expect(third.result.current.quota).toBeNull()
  await waitFor(() => expect(third.result.current.quota?.remaining).toBe(12))
  expect(api.rpc).toHaveBeenCalledTimes(2)
  act(() => notify('SIGNED_OUT', null))
  expect(third.result.current.quota).toBeNull()
  third.unmount()
})
