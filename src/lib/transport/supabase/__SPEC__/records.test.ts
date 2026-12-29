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
  metadata_revision: 0,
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

it('会话编辑按所见标题、原绑定和回复编号提交，删除使用已核对的范围', async () => {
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

  expect(db.rpc).toHaveBeenCalledWith('rename_ai_conversation', {
    p_id: 'c',
    p_title: '新标题',
    p_expected: summary.title,
  })

  result(summary)
  await conversations.updateConversation('c', { kind: 'finish', replyId: 'r' })

  expect(db.rpc).toHaveBeenCalledWith('finish_ai_reply', {
    p_id: 'c',
    p_reply_id: 'r',
    p_title: null,
  })

  result({ ...summary, resume_id: 'cv' })

  await conversations.updateConversation('c', {
    kind: 'bind',
    expected: null,
    resumeId: 'cv',
  })

  expect(db.rpc).toHaveBeenCalledWith('bind_ai_conversation_resume', {
    p_id: 'c',
    p_expected: null,
    p_next: 'cv',
  })

  const intent = {
    id: 'c',
    userId: 'owner',
    title: '原始',
    updatedAt: summary.updated_at,
    metadataRevision: 0,
    cloudResumeId: 'cv',
    messageCount: 1,
    attachmentCount: 1,
    removing: false,
    stamp: 'a'.repeat(64),
  }

  result(intent)

  const inspected = await conversations.inspectRemoval('c')

  if (!inspected) throw new Error('会话消失')

  await deleteConversation(inspected)

  expect(deleteConversationExperienceSources).toHaveBeenCalledWith(
    'c',
    'owner',
    intent.stamp,
  )

  expect(vi.mocked(invalidateConversationSummary).mock.calls).toEqual(
    Array(5).fill(['owner', 'c']),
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

  const missing = { code: 'PGRST202', message: 'search_ai_conversations' }

  result(null, missing)
  await expect(search()).rejects.toEqual(missing)
})

it('会话列缺失时保留读取错误，重试后拿到会话修订、消息修订和回复来源', async () => {
  const missing = {
    code: '42703',
    message: 'column metadata_revision does not exist',
  }

  const read = () => messages.getConversationWithMessages('owner', 'c')

  result(null, missing)
  await expect(read()).rejects.toEqual(missing)

  const conversation = { ...summary, metadata_revision: 4 }

  result([conversation])

  const page = await conversations.listConversations('owner')

  expect(page.conversations[0]).toMatchObject({ id: 'c', metadataRevision: 4 })

  expect(db.select).toHaveBeenLastCalledWith(
    expect.stringContaining('metadata_revision'),
  )

  result({
    ...conversation,
    ai_messages: [
      { ...row, role: 'assistant', reply_to: 'question', revision: 3 },
    ],
  })

  await expect(read()).resolves.toMatchObject({
    conversation: { id: 'c', metadataRevision: 4 },
    messages: [{ id: 'm', revision: 3, replyTo: 'question' }],
  })

  const [fields] = db.select.mock.lastCall!
  const [header, nested] = fields.split('ai_messages(')

  expect(header.split(',')).toContain('metadata_revision')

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

it('插入响应丢失时仅核实原操作，不重复替换分支。编辑按原消息提交并清除缓存', async () => {
  const accepts = (owner: string) => owner === 'owner'
  const intent = { ...row, branch: [{ id: 'old', revision: 1 }] }

  reject('offline')
  result({ ...row, role: 'assistant' })

  await expect(
    messages.insertMessage('c', intent, accepts),
  ).rejects.toMatchObject({ message: 'offline' })

  expect(invalidateConversationMessages).toHaveBeenCalledExactlyOnceWith('c')
  reject('duplicate')
  result(row)

  expect(await messages.insertMessage('c', intent, accepts)).toMatchObject({
    id: 'm',
    revision: 1,
  })

  expect(
    db.rpc.mock.calls.map(([name, input]) => [
      name,
      input.p_branch,
      input.p_check_only,
    ]),
  ).toEqual([
    ['write_ai_message', intent.branch, false],
    ['write_ai_message', intent.branch, true],
    ['write_ai_message', intent.branch, false],
    ['write_ai_message', intent.branch, true],
  ])

  result(row)

  const inserted = await messages.insertMessage('c', row, accepts)

  result({ ...row, role: 'assistant', revision: 2 })

  const updated = await messages.updateMessage({
    ...inserted,
    role: 'assistant',
    basis: [],
    parts: [{ type: 'text', text: '已修改' }],
  })

  expect(updated?.revision).toBe(2)

  expect(db.rpc).toHaveBeenCalledWith('edit_assistant_message', {
    p_conversation_id: 'c',
    p_message_id: 'm',
    p_expected: [],
    p_next: [{ type: 'text', text: '已修改' }],
  })

  expect(vi.mocked(invalidateConversationMessages).mock.calls).toEqual(
    Array(4).fill(['c']),
  )

  result('2026-12-23T00:00:00.000Z')

  await saveContextCheckpoint(
    'c',
    { expected: null, extend: false, messages: [inserted] },
    '摘要',
    'revision',
    34,
    signal,
  )

  expect(db.rpc).toHaveBeenCalledWith('save_ai_context_checkpoint', {
    p_id: 'c',
    p_expected: null,
    p_extend: false,
    p_messages: [{ id: 'm', revision: 1 }],
    p_boundary_id: 'm',
    p_summary: '摘要',
    p_fingerprint: 'revision',
    p_tokens: 34,
  })

  result(null)
  expect(await readContextCheckpoint('c', signal)).toBeNull()
})

it('重生成事务拒绝已丢失的引用时保留原对话，不把确定拒绝当作断线再次核对', async () => {
  const reference = {
    type: 'reference' as const,
    kind: 'experience' as const,
    id: '33333333-3333-4333-8333-333333333333',
    versionId: '44444444-4444-4444-a444-444444444444',
    label: '项目经历',
  }

  reject('source_version_unavailable', { code: 'PS422' })

  await expect(
    messages.insertMessage(
      'c',
      { ...row, branch: [{ id: 'old', revision: 1 }], parts: [reference] },
      () => true,
    ),
  ).rejects.toThrow('原对话已保留')

  expect(db.rpc).toHaveBeenCalledOnce()
  expect(invalidateConversationMessages).toHaveBeenCalledExactlyOnceWith('c')
})
