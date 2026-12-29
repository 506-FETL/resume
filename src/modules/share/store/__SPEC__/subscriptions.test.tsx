// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import QueryProvider from '@/lib/data/query-provider'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { share } from '@/modules/share/flows/__SPEC__/fixtures'
import { useShareDialogSnapshot } from '@/modules/share/flows/hooks/use-share-dialog-snapshot'
import quick from '../quick-dialog'
import { dialogKey } from '../data/readers'
import { cardsKey } from '../data/management'
import store, { useDialogShares } from '..'

const list = vi.hoisted(() => vi.fn())

vi.mock('@/modules/share/adapters/supabase/records', () => ({
  listResumeShares: list,
  getResumeShareRecord: vi.fn(),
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

test('管理弹窗先打开后收到卡片，确认期间固定原修订，重开读取最新修订', async () => {
  const key = cardsKey('owner', store.getState())

  const { result, rerender } = renderHook(
    (open: boolean) => useShareDialogSnapshot(open, share.id),
    { initialProps: true, wrapper: QueryProvider },
  )

  expect(result.current).toBeNull()
  act(() => client.setQueryData(key, { shares: [share], groups: {}, total: 1 }))
  await waitFor(() => expect(result.current?.id).toBe(share.id))

  const next = { ...share, settings_revision: share.settings_revision + 1 }

  act(() => client.setQueryData(key, { shares: [next], groups: {}, total: 1 }))
  expect(result.current?.settings_revision).toBe(share.settings_revision)
  rerender(false)
  rerender(true)
  expect(result.current?.settings_revision).toBe(next.settings_revision)
  act(() => login('different'))
  expect(result.current).toBeNull()
})

test('快捷弹窗等候分享结果时只订阅目标简历，切换账户清除快照', async () => {
  list.mockResolvedValue([])
  act(() => quick.getState().openDialog(share.resume_id, '简历'))
  await store.getState().loadDialogShares(share.resume_id)

  const { result } = renderHook(() => useShareDialogSnapshot(true, share.id), {
    wrapper: QueryProvider,
  })

  expect(result.current).toBeNull()
  act(() => client.setQueryData(dialogKey('owner', share.resume_id), [share]))
  await waitFor(() => expect(result.current?.id).toBe(share.id))
  act(() => login('other'))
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
