// @vitest-environment node
import { CancelledError, InfiniteQueryObserver } from '@tanstack/react-query'
import { accountIdentity } from '@/modules/identity/store/account'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { afterEach, expect, test, vi } from 'vitest'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import type { ListMessagesResult } from '../../contracts/history'
import { message } from '../agent/__SPEC__/messages'
import {
  bindConversationHistory,
  collectMessages,
  getConversations,
  getThread,
  upsertConversation,
  invalidateConversationMessages,
  invalidateConversationSummary,
} from '../conversation-history'

const cloud = {
  id: 'first',
  userId: 'A',
  title: '记录',
  cloudResumeId: 'cloud',
  resumeId: 'cloud',
  createdAt: '1',
  updatedAt: '1',
}

function history() {
  const queries = {
    listConversations: vi
      .fn<() => Promise<import('../../contracts/history').ConversationPage>>()
      .mockResolvedValue({ conversations: [], next: null }),
    getConversation: vi.fn(async () => null),
    getConversationWithMessages: vi.fn<() => Promise<ListMessagesResult>>(),
    listMessages: vi.fn<() => Promise<ListMessagesResult>>().mockResolvedValue({
      messages: [],
      hasMore: false,
    }),
  }

  const onText = vi.fn()
  const reads = bindConversationHistory(queries)

  return {
    ...reads,
    queries,
    onText,
    messages: (id: string, restore = false) =>
      reads.readLatestMessages('A', id, restore, onText),
  }
}

afterEach(() => client.clear())

test('会话写入只失效对应列表、详情与消息，旧读取取消后显示新结果', async () => {
  const {
    queries,
    loadAssistantConversations: list,
    loadConversationSummary: detail,
    messages,
  } = history()

  const first = list('A')
  const empty = detail('A', 'first')
  const unaffected = messages('second')

  await Promise.all([first, empty, unaffected])
  await detail('A', 'first')
  expect(queries.getConversation).toHaveBeenCalledOnce()

  const pending = messages('first')

  invalidateConversationSummary('A', 'first')
  queries.listMessages.mockResolvedValueOnce({ messages: [], hasMore: true })

  const current = messages('first')

  await expect(pending).rejects.toBeInstanceOf(CancelledError)
  expect((await current).hasMore).toBe(true)
  await messages('second')
  expect(queries.listMessages).toHaveBeenCalledTimes(3)
  await list('A')
  expect(queries.listConversations).toHaveBeenCalledTimes(2)
  await detail('A', 'first')
  expect(queries.getConversation).toHaveBeenCalledTimes(2)
})

test('账户 A → B → A 会清理三类会话读取，旧账户不重取也不回填', async () => {
  const {
    queries,
    loadAssistantConversations: list,
    loadConversationSummary: detail,
    messages,
  } = history()

  const firstPage = list('A')
  const firstDetail = detail('A', 'id')

  await Promise.all([firstPage, firstDetail])

  const old = deferred<ListMessagesResult>()

  queries.listMessages
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(old.promise)

  const stale = messages('other')
  const pending = messages('id')

  const previous = Promise.allSettled([pending, stale])

  invalidateConversationMessages('other')
  client.clear()

  const other = messages('id')

  expect(other).not.toBe(pending)
  await other
  client.clear()

  const current = messages('id')

  expect(current).not.toBe(other)
  await current
  old.resolve({ messages: [], hasMore: true })

  expect((await previous).map((result) => result.status)).toEqual([
    'rejected',
    'rejected',
  ])

  expect(queries.listMessages).toHaveBeenCalledTimes(4)
  expect((await messages('other')).hasMore).toBe(false)
  await messages('id')
  expect(queries.listMessages).toHaveBeenCalledTimes(5)
  await Promise.all([list('A'), detail('A', 'id')])
  expect(queries.getConversation).toHaveBeenCalledTimes(2)
  expect(queries.listConversations).toHaveBeenCalledTimes(2)
})

test('恢复会话和首次打开共用在途及已读消息，只为实际加载的助手正文预热一次', async () => {
  const { queries, messages, onText } = history()
  const pending = deferred<ListMessagesResult>()

  queries.getConversationWithMessages.mockReturnValueOnce(pending.promise)

  const restoring = messages('id', true)

  const opening = messages('id')

  expect(queries.getConversationWithMessages).toHaveBeenCalledWith('A', 'id')

  expect(onText).not.toHaveBeenCalled()

  pending.resolve({
    messages: [message('answer', [{ type: 'text', text: '正文' }])],
    hasMore: false,
  })

  await restoring
  expect(await opening).toBe(await restoring)
  expect(await messages('id')).toBe(await restoring)
  expect(queries.getConversationWithMessages).toHaveBeenCalledOnce()
  expect(queries.listMessages).not.toHaveBeenCalled()
  expect(onText).toHaveBeenCalledOnce()

  invalidateConversationMessages('id')

  queries.listMessages.mockResolvedValueOnce({
    messages: [
      message('question', [{ type: 'text', text: '问题' }], 'user'),
      message('thinking', [{ type: 'reasoning', text: '思考中' }]),
      message('empty', [{ type: 'text', text: '   ' }]),
    ],
    hasMore: false,
  })

  await messages('id')
  expect(queries.listMessages).toHaveBeenCalledWith('id')
  expect(onText).toHaveBeenCalledOnce()
})

test('未登录时新对话没有历史，不向云端拉取消息', async () => {
  const { queries, conversationMessagesQuery, onText } = history()

  await client.fetchInfiniteQuery(conversationMessagesQuery('', null, onText))

  expect(getThread(null)).toEqual({ messages: [], hasMore: false })
  expect(queries.listMessages).not.toHaveBeenCalled()
})

test('侧栏翻页按时间和主键去重排序，改名上移但不恢复已移除的会话', () => {
  vi.spyOn(accountIdentity, 'getState').mockReturnValue({
    userId: 'A',
    authStatus: 'authenticated',
  })

  const { queryKey } = history().conversationListQuery('A')
  const recent = { ...cloud, id: 'second', updatedAt: '2' }
  const other = { ...cloud, id: 'third', updatedAt: '2' }

  client.setQueryData(queryKey, {
    pages: [
      { conversations: [other, recent], next: recent },
      { conversations: [recent, cloud], next: null },
    ],
    pageParams: [undefined, recent],
  })

  expect(getConversations()).toEqual([other, recent, cloud])

  const renamed = { ...cloud, title: '修改后的标题', updatedAt: '3' }

  upsertConversation(renamed, 'metadata')
  upsertConversation({ ...cloud, id: 'removed' }, 'metadata')
  expect(getConversations()).toEqual([renamed, other, recent])
})

test('翻页会传递游标，失败后可重试且不覆盖首屏读取', async () => {
  const { queries, conversationListQuery } = history()
  const cursor = { id: 'last', updatedAt: '2026-12-23T01:00:00Z' }

  queries.listConversations.mockResolvedValueOnce({
    conversations: [],
    next: cursor,
  })

  const list = new InfiniteQueryObserver(client, conversationListQuery('A'))

  await list.refetch()
  queries.listConversations.mockRejectedValueOnce(new Error('暂时离线'))

  const failed = await list.fetchNextPage()

  expect(failed.isFetchNextPageError).toBe(true)
  expect(failed.data?.pages[0].next).toEqual(cursor)

  const next = await list.fetchNextPage()

  expect(queries.listConversations).toHaveBeenCalledTimes(3)
  expect(queries.listConversations).toHaveBeenLastCalledWith('A', cursor)
  expect(next.data?.pages).toHaveLength(2)
  expect(next.hasNextPage).toBe(false)
  list.destroy()
})

test('空列表从读取完成时开始计时，到期并发重读只请求一次，账号之间不复用', async () => {
  let now = 100

  vi.spyOn(Date, 'now').mockImplementation(() => now)

  const { queries, loadAssistantConversations: list } = history()
  const opening = list('A')

  now = 500
  await opening
  now = 30499
  await list('A')
  expect(queries.listConversations).toHaveBeenCalledOnce()
  now = 30500
  await Promise.all([list('A'), list('A'), list('B')])
  expect(queries.listConversations).toHaveBeenCalledTimes(3)
})

test('向上翻页复用同一游标，插入历史消息且不污染切换后的会话', async () => {
  const { queries, conversationMessagesQuery, onText } = history()
  const latest = message('second', [])
  const first = message('first', [])

  queries.listMessages.mockResolvedValueOnce({
    messages: [latest],
    hasMore: true,
  })

  const reader = new InfiniteQueryObserver(
    client,
    conversationMessagesQuery('A', 'one', onText),
  )

  await reader.refetch()

  const waiting = deferred<ListMessagesResult>()

  queries.listMessages.mockReturnValueOnce(waiting.promise)

  const pending = reader.fetchNextPage({ cancelRefetch: false })
  const again = reader.fetchNextPage({ cancelRefetch: false })

  expect(queries.listMessages).toHaveBeenCalledTimes(2)

  expect(queries.listMessages).toHaveBeenLastCalledWith('one', {
    before: { id: latest.id, createdAt: latest.createdAt },
  })

  const other = new InfiniteQueryObserver(
    client,
    conversationMessagesQuery('A', 'two', onText),
  )

  await other.refetch()
  waiting.resolve({ messages: [first], hasMore: false })
  await Promise.all([pending, again])

  expect(collectMessages(reader.getCurrentResult().data!).messages).toEqual([
    first,
    latest,
  ])

  expect(collectMessages(other.getCurrentResult().data!).messages).toEqual([])
  reader.destroy()
  other.destroy()
})

test('刷新侧栏保留本机选择，云端另行绑定时切换到新目标', async () => {
  const {
    queries,
    loadAssistantConversations: list,
    conversationListQuery,
  } = history()

  const { queryKey } = conversationListQuery('A')

  const local = { ...cloud, resumeId: 'local-1' }

  client.setQueryData(queryKey, {
    pages: [{ conversations: [local], next: null }],
    pageParams: [undefined],
  })

  queries.listConversations.mockResolvedValueOnce({
    conversations: [{ ...cloud, title: '新标题' }],
    next: null,
  })

  await client.invalidateQueries({ queryKey })

  expect((await list('A')).conversations).toEqual([
    { ...local, title: '新标题' },
  ])

  const changed = { ...cloud, resumeId: 'other', cloudResumeId: 'other' }

  queries.listConversations.mockResolvedValueOnce({
    conversations: [changed],
    next: null,
  })

  await client.invalidateQueries({ queryKey })
  expect((await list('A')).conversations).toEqual([changed])
})
