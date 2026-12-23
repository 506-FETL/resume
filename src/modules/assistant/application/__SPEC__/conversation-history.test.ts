// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest'
import { deferred } from '../../../../../tests/support/vitest/deferred'
import type { ListMessagesResult } from '../../contracts/history'
import { message } from '../agent/__SPEC__/messages'
import {
  bindConversationHistory,
  invalidateConversationMessages,
  invalidateConversationSummary,
  resetConversationReads,
} from '../conversation-history'

function history() {
  const queries = {
    listConversations: vi.fn(async () => ({ conversations: [], next: null })),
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
    messages: (id: string, restoreOwner?: string) =>
      reads.readLatestMessages(id, restoreOwner, onText),
  }
}

afterEach(resetConversationReads)

test('会话写入只失效对应列表、详情与消息，旧消息接续新结果', async () => {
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
  expect(detail('A', 'first')).toBe(empty)

  const pending = messages('first')

  invalidateConversationSummary('A', 'first')
  queries.listMessages.mockResolvedValueOnce({ messages: [], hasMore: true })

  const current = messages('first')

  expect(await pending).toBe(await current)
  expect((await current).hasMore).toBe(true)
  expect(messages('second')).toBe(unaffected)
  expect(list('A')).not.toBe(first)
  expect(detail('A', 'first')).not.toBe(empty)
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

  invalidateConversationMessages('other')
  resetConversationReads()

  const other = messages('id')

  expect(other).not.toBe(pending)
  await other
  resetConversationReads()

  const current = messages('id')

  expect(current).not.toBe(other)
  await current
  old.resolve({ messages: [], hasMore: true })
  await Promise.all([pending, stale])
  expect(queries.listMessages).toHaveBeenCalledTimes(4)
  expect((await messages('other')).hasMore).toBe(false)
  expect(messages('id')).toBe(current)
  expect(list('A')).not.toBe(firstPage)
  expect(detail('A', 'id')).not.toBe(firstDetail)
})

test('恢复会话和首次打开共用在途及已读消息，只为实际加载的助手正文预热一次', async () => {
  const { queries, messages, onText } = history()
  const pending = deferred<ListMessagesResult>()

  queries.getConversationWithMessages.mockReturnValueOnce(pending.promise)

  const restoring = messages('id', 'owner')

  expect(messages('id')).toBe(restoring)

  expect(queries.getConversationWithMessages).toHaveBeenCalledWith(
    'owner',
    'id',
  )

  expect(onText).not.toHaveBeenCalled()

  pending.resolve({
    messages: [message('answer', [{ type: 'text', text: '正文' }])],
    hasMore: false,
  })

  await restoring
  expect(messages('id')).toBe(restoring)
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

test('翻页会传递游标，失败后可重试且不覆盖首屏读取', async () => {
  const { queries, loadAssistantConversations: list } = history()
  const cursor = { id: 'last', updatedAt: '2026-12-23T01:00:00Z' }
  const first = list('A')

  await first
  queries.listConversations.mockRejectedValueOnce(new Error('暂时离线'))
  await expect(list('A', cursor)).rejects.toThrow('暂时离线')
  await list('A', cursor)

  expect(queries.listConversations).toHaveBeenCalledTimes(3)
  expect(queries.listConversations).toHaveBeenLastCalledWith('A', cursor)
  expect(list('A')).toBe(first)
})
