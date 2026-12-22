import assert from 'node:assert/strict'
import { test, onTestFinished } from 'vitest'
import {
  conversationDetailReads,
  conversationMessageReads,
  conversationPageReads,
  invalidateConversationSummary,
  resetConversationReads,
} from '../history-cache'
import { deferred } from '../../../../../../tests/support/vitest/deferred'

test('会话写入只失效对应列表、详情与消息，旧消息接续新结果', async () => {
  onTestFinished(resetConversationReads)

  const list = async () => ({ conversations: [], next: null })
  const detail = async () => null
  const messages = async () => ({ messages: [], hasMore: false })
  const first = conversationPageReads.read('A', list)
  const empty = conversationDetailReads.read('first', detail)
  const unaffected = conversationMessageReads.read('second', messages)

  await Promise.all([first, empty, unaffected])
  assert.equal(conversationDetailReads.read('first', detail), empty)

  const pending = conversationMessageReads.read('first', messages)

  invalidateConversationSummary('A', 'first')

  const current = conversationMessageReads.read('first', async () => ({
    messages: [],
    hasMore: true,
  }))

  assert.equal(await pending, await current)
  assert.equal(conversationMessageReads.read('second', messages), unaffected)
  assert.notEqual(conversationPageReads.read('A', list), first)
  assert.notEqual(conversationDetailReads.read('first', detail), empty)
})

test('账户 A → B → A 会清理三类会话读取，旧账户不重取也不回填', async () => {
  onTestFinished(resetConversationReads)

  const list = async () => ({ conversations: [], next: null })
  const detail = async () => null
  const firstPage = conversationPageReads.read('A', list)
  const firstDetail = conversationDetailReads.read('id', detail)

  await Promise.all([firstPage, firstDetail])

  let reads = 0

  const old = deferred<{ messages: []; hasMore: boolean }>()

  const stale = conversationMessageReads.read('other', () => {
    reads += 1

    return old.promise
  })

  const pending = conversationMessageReads.read('id', () => old.promise)

  conversationMessageReads.invalidate('other')
  resetConversationReads()

  const messages = async () => ({ messages: [], hasMore: false })
  const other = conversationMessageReads.read('id', messages)

  assert.notEqual(other, pending)
  await other
  resetConversationReads()

  const current = conversationMessageReads.read('id', messages)

  assert.notEqual(current, other)
  await current
  old.resolve({ messages: [], hasMore: true })
  await Promise.all([pending, stale])
  assert.equal(reads, 1)

  assert.equal(
    (await conversationMessageReads.read('other', messages)).hasMore,
    false,
  )

  assert.equal(conversationMessageReads.read('id', messages), current)
  assert.notEqual(conversationPageReads.read('A', list), firstPage)
  assert.notEqual(conversationDetailReads.read('id', detail), firstDetail)
})
