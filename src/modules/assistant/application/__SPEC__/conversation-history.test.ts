// @vitest-environment node
import { CancelledError } from '@tanstack/react-query'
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
    messages: (id: string, restore = false) =>
      reads.readLatestMessages('A', id, restore, onText),
  }
}

afterEach(resetConversationReads)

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
  resetConversationReads()

  const other = messages('id')

  expect(other).not.toBe(pending)
  await other
  resetConversationReads()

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
  expect(await list('A')).toBe(await first)
  expect(queries.listConversations).toHaveBeenCalledTimes(3)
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

test('向上翻页复用同一游标，消息变更后重新读取历史页', async () => {
  const { readOlderMessages, queries } = history()
  const before = { id: 'second', createdAt: '2026-12-30T00:00:00Z' }
  const load = () => readOlderMessages('A', 'one', before)

  await Promise.all([load(), load()])

  expect(queries.listMessages).toHaveBeenCalledExactlyOnceWith('one', {
    before,
  })

  await readOlderMessages('A', 'one', { ...before, id: 'first' })
  expect(queries.listMessages).toHaveBeenCalledTimes(2)

  invalidateConversationMessages('one')
  await load()
  expect(queries.listMessages).toHaveBeenCalledTimes(3)
})
