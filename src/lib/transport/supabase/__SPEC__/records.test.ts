import { it, vi, expect } from 'vitest'
import { db, result, reject } from './query-client'
import { deleteConversation } from '@/composition/assistant/delete-conversation'
import * as conversations from '../../../../modules/assistant/adapters/supabase/conversations'
import * as messages from '../../../../modules/assistant/adapters/supabase/messages'
import {
  saveContextCheckpoint,
  readContextCheckpoint,
} from '../../../../modules/assistant/adapters/supabase/context'
import { deleteConversationExperienceSources } from '@/composition/experience/changes'
import {
  invalidateConversationMessages,
  invalidateConversationSummary,
} from '@/modules/assistant/application/conversation-history'

vi.mock('@/composition/experience/changes', () => ({
  deleteConversationExperienceSources: vi.fn(),
}))

vi.mock('@/modules/assistant/application/conversation-history', () => ({
  invalidateConversationMessages: vi.fn(),
  invalidateConversationSummary: vi.fn(),
}))

const summary = {
  id: 'c',
  user_id: 'owner',
  updated_at: '2026-01-01',
  title: '原始',
}

const row = {
  id: 'm',
  conversation_id: 'c',
  user_id: 'owner',
  created_at: '2026-01-01',
  parts: [],
  role: 'user' as const,
}

const signal = new AbortController().signal

it('摘要多取一条判断下一页，同时间用编号定位，单项按账户读取', async () => {
  result(Array.from({ length: 21 }, (_, i) => ({ ...summary, id: String(i) })))

  const first = await conversations.listConversations('owner')

  expect(first.conversations).toHaveLength(20)
  expect(first.next).toMatchObject({ id: '19', updatedAt: summary.updated_at })
  result([summary])

  expect(
    (await conversations.listConversations('owner', first.next!)).next,
  ).toBeNull()

  expect(db.or).toHaveBeenCalledWith(expect.stringContaining('id.lt.19'))
  result(summary)

  expect(await conversations.getConversation('owner', 'c')).toMatchObject({
    userId: 'owner',
    resumeId: null,
  })
})

it('重复创建只读回同账户记录，切换账户和取消都停止写入', async () => {
  await expect(
    conversations.createConversation('题目', { ownerId: 'another' }),
  ).rejects.toThrow('账户已切换')

  await expect(
    conversations.createConversation('题目', { signal: AbortSignal.abort() }),
  ).rejects.toMatchObject({ name: 'AbortError' })

  expect(db.insert).not.toHaveBeenCalled()
  reject('duplicate', { code: '23505' })
  result(summary)

  expect(
    await conversations.createConversation('重试', { id: 'c', signal }),
  ).toMatchObject({ title: '原始' })

  expect(db.eq.mock.calls).toEqual([
    ['id', 'c'],
    ['user_id', 'owner'],
  ])

  expect(db.abortSignal).toHaveBeenCalledTimes(2)
  result(summary)
  await conversations.createConversation('原始', { id: 'c' })
  expect(invalidateConversationSummary).toHaveBeenCalledTimes(2)
})

it('更新、时间刷新、解绑和删除只在成功后通知缓存', async () => {
  reject('offline')

  await expect(
    conversations.updateConversation('c', { title: '新标题' }),
  ).rejects.toMatchObject({ message: 'offline' })

  expect(invalidateConversationSummary).not.toHaveBeenCalled()
  result({ ...summary, title: '服务端标题' })

  expect(
    (await conversations.updateConversation('c', { title: '新标题' })).title,
  ).toBe('服务端标题')

  result(summary)
  await conversations.touchConversation('c')
  result(null)
  await conversations.updateConversationResumeBinding('c', null)
  expect(db.update).toHaveBeenLastCalledWith({ resume_id: null })
  await deleteConversation('c')
  expect(deleteConversationExperienceSources).toHaveBeenCalledWith('c')

  expect(vi.mocked(invalidateConversationSummary).mock.calls).toEqual(
    Array(4).fill(['owner', 'c']),
  )
})

it('搜索响应校验角色和命中类型，区分接口缺失', async () => {
  const search = () =>
    conversations.searchConversations({ query: '经历', offset: 3, signal })

  result([
    { role: null, match_type: 'title', conversation_id: 'c', relevance: '1.5' },
  ])

  expect(await search()).toMatchObject([
    {
      conversationId: 'c',
      relevance: 1.5,
      matchType: 'title',
      messageId: null,
    },
  ])

  expect(db.rpc).toHaveBeenCalledWith('search_ai_conversations', {
    p_search_query: '经历',
    p_result_limit: 20,
    p_result_offset: 3,
  })

  result([{ role: 'other' }])
  await expect(search()).rejects.toThrow('角色')
  result([{ role: 'user', match_type: 'content' }])
  await expect(search()).rejects.toThrow('命中类型')

  expect(
    conversations.isConversationSearchUnavailable({ code: 'PGRST202' }),
  ).toBe(true)

  expect(
    conversations.isConversationSearchUnavailable({ message: 'timeout' }),
  ).toBe(false)
})

it('首次读取与历史翻页都去掉额外行并按正序交付消息', async () => {
  const rows = Array.from({ length: 31 }, (_, i) => ({ ...row, id: String(i) }))

  result({ ...summary, ai_messages: rows })

  const first = await messages.getConversationWithMessages('owner', 'c')

  expect(first.hasMore).toBe(true)
  expect(first.messages[0].id).toBe('29')
  result(null)

  expect(await messages.getConversationWithMessages('owner', 'gone')).toEqual({
    conversation: null,
    messages: [],
    hasMore: false,
  })

  result(rows.slice(0, 3))

  const page = await messages.listMessages('c', {
    limit: 2,
    before: { id: 'b', createdAt: '2' },
    after: { id: 'a', createdAt: '1' },
    signal,
  })

  expect(page.messages.map((m) => m.id)).toEqual(['1', '0'])

  expect(db.or.mock.calls).toEqual([
    [expect.stringContaining('id.lt.b')],
    [expect.stringContaining('id.gt.a')],
  ])

  result(row)

  expect(await messages.getHistoricalMessage('owner', 'c', 'm')).toMatchObject({
    conversationId: 'c',
    userId: 'owner',
  })
})

it('插入响应丢失时只接受同一角色的原记录，成功修改和截断后清除读取缓存', async () => {
  reject('offline')
  result({ ...row, role: 'assistant' })

  await expect(messages.insertMessage('c', row)).rejects.toMatchObject({
    message: 'offline',
  })

  expect(invalidateConversationMessages).not.toHaveBeenCalled()
  reject('duplicate')
  result(row)
  expect(await messages.insertMessage('c', row)).toMatchObject({ id: 'm' })
  result(row)

  const inserted = await messages.insertMessage('c', row)

  result(row)
  await messages.updateMessage('m', { parts: [] })
  result(null)
  await messages.truncateMessages('c', 'm', 'owner')

  expect(db.rpc).toHaveBeenCalledWith('truncate_ai_messages', {
    p_conversation_id: 'c',
    p_message_id: 'm',
    p_user_id: 'owner',
  })

  expect(vi.mocked(invalidateConversationMessages).mock.calls).toEqual(
    Array(4).fill(['c']),
  )

  result(null)
  await saveContextCheckpoint('c', inserted, '摘要', 'revision', 34, signal)

  expect(db.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      boundary_message_id: 'm',
      boundary_created_at: row.created_at,
      user_id: 'owner',
      source_fingerprint: 'revision',
    }),
  )

  result(null)
  expect(await readContextCheckpoint('c', signal)).toBeNull()
})
