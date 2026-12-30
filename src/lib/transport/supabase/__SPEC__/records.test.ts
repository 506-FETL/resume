import { it, vi, expect } from 'vitest'
import { db, result, reject } from './query-client'
import { deleteConversation } from '@/modules/assistant/application/conversations-service'
import * as conversations from '../../../../modules/assistant/adapters/supabase/conversations'
import * as messages from '../../../../modules/assistant/adapters/supabase/messages'
import {
  saveContextCheckpoint,
  readContextCheckpoint,
} from '../../../../modules/assistant/adapters/supabase/context'
import { deleteConversationExperienceSources } from '@/modules/experience/adapters/remote/api'
import {
  invalidateConversationMessages,
  invalidateConversationSummary,
} from '@/modules/assistant/application/conversation-history'

vi.mock('@/modules/experience/adapters/remote/api', () => ({
  deleteConversationExperienceSources: vi.fn(),
}))

vi.mock(
  import('@/modules/assistant/application/conversation-history'),
  async (importOriginal) => ({
    ...(await importOriginal()),
    invalidateConversationMessages: vi.fn(),
    invalidateConversationSummary: vi.fn(),
  }),
)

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
  revision: 1,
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

it('会话编辑按所见标题和原绑定提交', async () => {
  const rename = {
    kind: 'rename' as const,
    expected: summary.title,
    title: '新标题',
  }

  reject('offline')

  await expect(
    conversations.updateConversation('c', rename),
  ).rejects.toMatchObject({ message: 'offline' })

  expect(invalidateConversationSummary).toHaveBeenCalledWith('owner', 'c')
  result({ ...summary, title: '服务端标题' })

  expect((await conversations.updateConversation('c', rename)).title).toBe(
    '服务端标题',
  )

  expect(db.update).toHaveBeenCalledWith({ title: '新标题' })
  expect(db.eq).toHaveBeenCalledWith('title', summary.title)
  result(null)

  await expect(conversations.updateConversation('c', rename)).rejects.toThrow(
    '会话已变化',
  )

  result({ ...summary, resume_id: 'next' })

  await conversations.updateConversation('c', {
    kind: 'bind',
    resumeId: 'next',
    expected: null,
  })

  expect(db.rpc).toHaveBeenCalledWith('bind_ai_conversation_resume', {
    p_id: 'c',
    p_expected: null,
    p_next: 'next',
  })
})

it('删除会话走附件清理，断线后只在确认会话不存在时视为成功', async () => {
  const intent = { id: 'c', userId: 'owner', title: '对话' }

  vi.mocked(deleteConversationExperienceSources).mockRejectedValue(
    Error('离线'),
  )

  result(summary)
  await expect(deleteConversation(intent)).rejects.toThrow('离线')
  result(null)
  await deleteConversation(intent)
  expect(deleteConversationExperienceSources).toHaveBeenCalledWith('c', 'owner')
  expect(invalidateConversationSummary).toHaveBeenCalledWith('owner', 'c')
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

  const missing = { code: 'PGRST202', message: 'search_ai_conversations' }

  result(null, missing)
  await expect(search()).rejects.toEqual(missing)
})

it('会话列缺失时保留读取错误，重试后拿到消息修订和回复来源', async () => {
  const missing = {
    code: '42703',
    message: 'column reply_to does not exist',
  }

  const read = () => messages.getConversationWithMessages('owner', 'c')

  result(null, missing)
  await expect(read()).rejects.toEqual(missing)

  result({
    ...summary,
    ai_messages: [
      { ...row, role: 'assistant', reply_to: 'question', revision: 3 },
    ],
  })

  await expect(read()).resolves.toMatchObject({
    conversation: { id: 'c' },
    messages: [{ id: 'm', revision: 3, replyTo: 'question' }],
  })

  const [fields] = db.select.mock.lastCall!
  const [header, nested] = fields.split('ai_messages(')

  expect(header).toContain('title')

  expect(nested.replace(')', '').split(',')).toEqual(
    expect.arrayContaining(['revision', 'reply_to']),
  )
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

it('创建消息断线后由用户重发，保留编号，只发送一次写请求', async () => {
  reject('offline')

  await expect(messages.insertMessage(null, row)).rejects.toMatchObject({
    message: 'offline',
  })

  expect(db.rpc).toHaveBeenCalledTimes(1)
  result({ conversation: summary, message: row })

  const { message } = await messages.insertMessage(null, row)

  expect(message.id).toBe(row.id)
  expect(db.rpc.mock.calls[0]).toEqual(db.rpc.mock.calls[1])
  expect(invalidateConversationSummary).toHaveBeenCalledWith('owner', 'c')
})

it('编辑助手回复按单行修订保存，实际更新后失效缓存，摘要只写边界', async () => {
  const answer = { ...row, role: 'assistant', revision: 2 }

  result({ message: answer, conversation: summary })

  const { message } = await messages.insertMessage('c', {
    id: 'm',
    role: 'assistant',
    replyTo: 'user',
    parts: [],
  })

  result({ ...answer, revision: 3 })
  expect((await messages.updateMessage(message)).revision).toBe(3)
  expect(db.eq).toHaveBeenCalledWith('revision', 2)
  expect(invalidateConversationMessages).toHaveBeenCalledWith('c')
  result(null)
  await expect(messages.updateMessage(message)).rejects.toThrow('已变化')
  result(null)
  await saveContextCheckpoint(message, '摘要', '来源', 24, signal)

  expect(db.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      conversation_id: 'c',
      boundary_message_id: 'm',
      summary: '摘要',
    }),
  )

  result(null)
  await expect(readContextCheckpoint('c', signal)).resolves.toBeNull()
})

it('替换提问只提交起止编号，引用已失效时不重放写入', async () => {
  result(null, { code: 'PS422' })

  await expect(
    messages.insertMessage('c', {
      ...row,
      replaceFrom: 'first',
      expectedLast: 'last',
    }),
  ).rejects.toThrow('资料已不可用')

  expect(db.rpc).toHaveBeenCalledExactlyOnceWith(
    'write_ai_message',
    expect.objectContaining({
      p_replace_from: 'first',
      p_expected_last: 'last',
    }),
  )
})
