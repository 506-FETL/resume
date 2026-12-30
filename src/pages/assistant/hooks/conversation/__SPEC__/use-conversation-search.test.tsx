// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import QueryProvider from '@/lib/data/query-provider'
import { workspaceQueryClient } from '@/lib/data/query-client'
import user, { type SupabaseUser } from '@/modules/identity/store'
import { searchConversations } from '@/modules/assistant/application/conversations-service'
import type { AiConversationSearchResult } from '@/modules/assistant/contracts/types'
import { useConversationSearch } from '../use-conversation-search'
import { CONVERSATION_SEARCH_PAGE_SIZE } from '../../../const'

vi.mock('@/modules/assistant/application/conversations-service', () => ({
  searchConversations: vi.fn(),
}))

const search = vi.mocked(searchConversations)

function result(id: number) {
  return {
    conversationId: String(id),
    matchType: 'title',
    messageId: null,
  } as AiConversationSearchResult
}

beforeEach(() =>
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser),
)

afterEach(() => {
  user.getState().setCurrentUser(null)
  workspaceQueryClient.clear()
  vi.clearAllMocks()
})

it('历史搜索翻页失败保留结果，重试从原位置继续并合并重复项', async () => {
  const size = CONVERSATION_SEARCH_PAGE_SIZE

  search
    .mockResolvedValueOnce(
      Array.from({ length: size + 1 }, (_, i) => result(i)),
    )
    .mockRejectedValueOnce(Error('网络中断'))
    .mockResolvedValueOnce([result(size - 1), result(size)])

  const view = renderHook(() => useConversationSearch(true), {
    wrapper: QueryProvider,
  })

  act(() => view.result.current.setQuery('  项目  '))
  await waitFor(() => expect(view.result.current.hasMore).toBe(true))
  expect(view.result.current.results).toHaveLength(size)

  act(() => {
    view.result.current.loadMore()
  })

  await waitFor(() => expect(view.result.current.status).toBe('error'))
  expect(view.result.current.results).toHaveLength(size)

  act(() => {
    view.result.current.retry()
  })

  await waitFor(() =>
    expect(view.result.current.results).toHaveLength(size + 1),
  )

  expect(search.mock.calls.map(([options]) => options.offset)).toEqual([
    0,
    size,
    size,
  ])

  expect(search.mock.calls[0][0].query).toBe('项目')
  expect(view.result.current.hasMore).toBe(false)
})

it('改搜别的关键词时取消上次请求并清空旧结果', async () => {
  search
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce([])

  const view = renderHook(() => useConversationSearch(true), {
    wrapper: QueryProvider,
  })

  act(() => view.result.current.setQuery('项目'))
  await waitFor(() => expect(search).toHaveBeenCalledOnce())

  const { signal } = search.mock.calls[0][0]

  act(() => view.result.current.setQuery('薪资'))
  expect(signal?.aborted).toBe(true)
  await waitFor(() => expect(view.result.current.status).toBe('empty'))
  expect(view.result.current.results).toEqual([])
})
