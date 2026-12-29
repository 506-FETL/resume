// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import QueryProvider from '@/lib/data/query-provider'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { workspaceQueryClient } from '@/lib/data/query-client'
import user, { type SupabaseUser } from '@/modules/identity/store'
import {
  invalidateVersionPages,
  resumeOptionPages,
  versionOptionPages,
} from '../pages'
import { useOptionPage } from '../use-option-page'

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

afterEach(() => {
  cleanup()
  user.getState().setCurrentUser(null)
  workspaceQueryClient.clear()
})

test('候选在分享和跟进共用关键词查询，空搜按排序、页码和账号隔离', async () => {
  login('a')

  const read = vi.fn(async (_: string, keyword: string, offset: number) => [
    { resume_id: String(offset), display_name: keyword || '简历' },
  ])

  const { result } = renderHook(
    () => ({
      name: useOptionPage(resumeOptionPages, '', true, read),
      recent: useOptionPage(resumeOptionPages, '', true, read, 'recent'),
    }),
    { wrapper: QueryProvider },
  )

  await waitFor(() => expect(result.current.name.items).toHaveLength(1))
  expect(read).toHaveBeenCalledTimes(2)

  act(() => {
    result.current.name.onSearch('开发')
    result.current.recent.onSearch('开发')
  })

  await waitFor(() =>
    expect(result.current.recent.items[0]?.display_name).toBe('开发'),
  )

  expect(read).toHaveBeenCalledTimes(3)
  act(() => result.current.name.setPage(1))

  await waitFor(() =>
    expect(result.current.name.items[0]?.resume_id).not.toBe('0'),
  )

  await waitFor(() => expect(result.current.name.items).toHaveLength(1))
  expect(read).toHaveBeenCalledTimes(4)
  act(() => login('b'))
  await waitFor(() => expect(read).toHaveBeenCalledTimes(6))

  expect(
    workspaceQueryClient
      .getQueryCache()
      .getAll()
      .filter((query) => query.state.status === 'success'),
  ).toHaveLength(2)
})

test('版本定向失效后拒绝迟到响应，保留失败原因并允许重试', async () => {
  login('a')

  const old = deferred<{ id: number }[]>()

  const read = vi
    .fn(async (target: string) => [{ id: target === 'b' ? 2 : 3 }])
    .mockReturnValueOnce(old.promise)

  const { result } = renderHook(
    () => ({
      a: useOptionPage(versionOptionPages, 'a', true, read),
      b: useOptionPage(versionOptionPages, 'b', true, read),
    }),
    { wrapper: QueryProvider },
  )

  await waitFor(() => expect(result.current.b.items).toEqual([{ id: 2 }]))
  read.mockRejectedValueOnce(new Error('暂时离线'))
  act(() => invalidateVersionPages('a'))
  await waitFor(() => expect(result.current.a.error).toBe(true))

  expect(
    workspaceQueryClient
      .getQueryCache()
      .getAll()
      .some((q) => q.state.error?.message === '暂时离线'),
  ).toBe(true)

  act(() => {
    result.current.a.retry()
  })

  await waitFor(() => expect(result.current.a.items).toEqual([{ id: 3 }]))
  old.resolve([{ id: 1 }])
  await old.promise
  expect(result.current.a.items).toEqual([{ id: 3 }])
  expect(result.current.b.items).toEqual([{ id: 2 }])
  expect(read).toHaveBeenCalledTimes(4)
})
