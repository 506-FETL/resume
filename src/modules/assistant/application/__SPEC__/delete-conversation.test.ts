import { expect, test, vi } from 'vitest'
import { bindConversationRemoval } from '../delete-conversation'

const intent = {
  id: 'c',
  userId: 'a',
  title: '会话',
  updatedAt: '2026-12-23T00:00:00Z',
  metadataRevision: 0,
  cloudResumeId: null,
  messageCount: 2,
  attachmentCount: 1,
  removing: false,
  stamp: 'a'.repeat(64),
}

function setup() {
  const ports = {
    readOwner: vi.fn().mockResolvedValue({ id: 'a' }),
    discardEmpty: vi.fn(),
    inspect: vi.fn().mockResolvedValue(intent),
    removeWithSources: vi.fn(),
    invalidate: vi.fn(),
  }

  return { ...ports, ...bindConversationRemoval(ports) }
}

test('删除前核对原账号，明确失败使摘要失效，重试仍使用已确认的范围', async () => {
  const session = setup()

  session.readOwner.mockResolvedValueOnce(null)

  await expect(session.deleteConversation(intent)).rejects.toThrow(
    '登录状态已改变',
  )

  expect(session.removeWithSources).not.toHaveBeenCalled()
  expect(session.invalidate).not.toHaveBeenCalled()

  session.removeWithSources.mockRejectedValueOnce(Error('failed'))
  await expect(session.deleteConversation(intent)).rejects.toThrow('failed')
  expect(session.inspect).toHaveBeenCalledExactlyOnceWith('c')
  expect(session.invalidate).toHaveBeenCalledExactlyOnceWith('a', 'c')
  await session.deleteConversation(intent)
  expect(session.removeWithSources.mock.calls).toEqual([[intent], [intent]])
  expect(session.invalidate).toHaveBeenCalledTimes(2)
})

test('删除丢失回执时只核实当前账号，会话已不存在时不重复删除', async () => {
  const session = setup()

  session.removeWithSources.mockRejectedValue(Error('offline'))

  session.inspect
    .mockResolvedValueOnce({ ...intent, removing: true })
    .mockResolvedValueOnce(null)

  await expect(session.deleteConversation(intent)).rejects.toThrow('仍在清理')
  await session.deleteConversation(intent)
  expect(session.removeWithSources).toHaveBeenCalledTimes(2)

  session.readOwner
    .mockResolvedValueOnce({ id: 'a' })
    .mockResolvedValueOnce({ id: 'b' })

  session.inspect.mockResolvedValueOnce(null)

  await expect(session.deleteConversation(intent)).rejects.toThrow(
    '登录状态已改变',
  )
})

test('取消刚创建的会话只提交一次条件删除，不预检也不删除附件', async () => {
  const session = setup()

  const conversation = {
    ...intent,
    createdAt: intent.updatedAt,
    resumeId: null,
  }

  await session.discardEmptyConversation(conversation)
  expect(session.discardEmpty).toHaveBeenCalledExactlyOnceWith(conversation)
  expect(session.invalidate).toHaveBeenCalledExactlyOnceWith('a', 'c')
  expect(session.inspect).not.toHaveBeenCalled()
  expect(session.removeWithSources).not.toHaveBeenCalled()

  await session.discardEmptyConversation({
    ...conversation,
    metadataRevision: 1,
  })

  expect(session.discardEmpty).toHaveBeenCalledTimes(1)
})
