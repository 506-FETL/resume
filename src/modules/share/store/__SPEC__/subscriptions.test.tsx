// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import QueryProvider from '@/lib/data/query-provider'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { share } from '@/modules/share/flows/__SPEC__/fixtures'
import type { ReactNode } from 'react'
import {
  ShareDialogRowsContext,
  useShareDialogSnapshot,
} from '@/modules/share/flows/hooks/use-share-dialog-snapshot'
import { useDialogShares } from '..'

const list = vi.hoisted(() => vi.fn())

vi.mock('@/modules/share/adapters/supabase/records', () => ({
  listResumeShares: list,
}))

vi.mock('@/modules/share/adapters/supabase/management', () => ({
  readShareManagementPage: vi.fn(),
  readShareManagementCounts: vi.fn(),
}))

function login(id: string) {
  user.getState().setCurrentUser({ id } as SupabaseUser)
}

beforeEach(() => {
  login('owner')
  list.mockReset()
})

afterEach(() => {
  cleanup()
  user.getState().setCurrentUser(null)
  client.clear()
})

test('管理弹窗等列表返回，确认期间固定修订，重开读新值，切号清空', () => {
  let shares: (typeof share)[] = []

  const { result, rerender } = renderHook(
    (open: boolean) => useShareDialogSnapshot(open, share.id),
    {
      initialProps: true,
      wrapper: ({ children }: { children: ReactNode }) => (
        <ShareDialogRowsContext value={shares}>
          {children}
        </ShareDialogRowsContext>
      ),
    },
  )

  expect(result.current).toBeNull()
  shares = [share]
  rerender(true)
  expect(result.current).toBe(share)

  const next = { ...share, settings_revision: share.settings_revision + 1 }

  shares = [next]
  rerender(true)
  expect(result.current).toBe(share)
  rerender(false)
  rerender(true)
  expect(result.current).toBe(next)
  shares = []
  rerender(true)
  expect(result.current).toBeNull()
})

test('独立订阅快捷分享，切号自动切换查询，迟到结果不回填', async () => {
  list.mockResolvedValueOnce([share]).mockResolvedValueOnce([])

  const { result } = renderHook(() => useDialogShares(share.resume_id), {
    wrapper: QueryProvider,
  })

  await waitFor(() => expect(result.current.shares).toEqual([share]))
  act(() => login('other'))
  expect(result.current.shares).toEqual([])
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
})
