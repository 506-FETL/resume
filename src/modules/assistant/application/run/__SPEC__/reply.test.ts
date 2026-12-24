import { expect, it, vi } from 'vitest'
import type { AiMessage, AiMessagePart } from '../../../contracts/types'
import { call, message } from '../../agent/__SPEC__/messages'
import { completeAssistantReply, persistAssistantReply } from '../reply'

const generated: AiMessagePart[] = [
  call('save_resume', { saved: true }),
  { type: 'text', text: '已保存' },
]

const final = { ...message('reply', generated), replyTo: 'question' }

function setup() {
  const controller = new AbortController()

  const target = {
    ownerId: 'owner',
    messageId: 'reply',
    replyTo: 'question',
    conversationId: 'thread',
    signal: controller.signal,
  }

  const ports = {
    generate: vi
      .fn<Parameters<typeof completeAssistantReply>[1]['generate']>()
      .mockResolvedValue(generated),
    save: vi
      .fn<(message: AiMessage) => Promise<AiMessage>>()
      .mockImplementation(async (row) => row),
    now: () => final.createdAt,
    currentOwner: vi.fn(() => true),
  }

  return {
    controller,
    run: () => completeAssistantReply(target, ports),
    ...ports,
  }
}

it('只有确认消息落库后才完成整轮', async () => {
  const session = setup()

  expect(await session.run()).toEqual({ kind: 'complete', saved: final })
  expect(session.generate).toHaveBeenCalledOnce()
  expect(session.save).toHaveBeenCalledWith(final)
})

it('最终保存丢回执时保留完整输出、原编号，恢复只补存，不重跑工具', async () => {
  const session = setup()

  session.save.mockRejectedValueOnce(Error('timeout'))

  const result = await session.run()

  expect(result).toMatchObject({ kind: 'paused', pending: final })

  if (result.kind === 'complete' || !result.pending)
    throw Error('应保留待写消息')

  expect(session.save).toHaveBeenCalledOnce()

  expect(await persistAssistantReply(result.pending, session.save)).toEqual(
    final,
  )

  expect(session.save.mock.calls[0]).toEqual(session.save.mock.calls[1])
  expect(session.generate).toHaveBeenCalledOnce()
})

it('中断保留已完成写入，取消未确认的工具和加载中的技能', async () => {
  const session = setup()

  const progress: AiMessagePart[] = [
    generated[0],
    { ...call('edit', {}, 2), state: 'awaiting-confirm' },
    {
      type: 'skill-activity',
      id: 'a',
      skillId: 'task',
      version: '1',
      displayName: '任务',
      state: 'loading',
    },
  ]

  session.generate.mockImplementationOnce(async (publish) => {
    publish(progress)
    session.controller.abort()

    throw session.controller.signal.reason
  })

  expect(await session.run()).toMatchObject({
    kind: 'interrupted',
    saved: {
      parts: [
        generated[0],
        { state: 'cancelled', result: { cancelled: true } },
        { state: 'error' },
        { type: 'text', text: expect.stringContaining('停止') },
      ],
    },
  })

  expect(progress[1]).toMatchObject({ state: 'awaiting-confirm' })
  expect(session.save).toHaveBeenCalledOnce()
})

it('生成异常保留进展；写入也未确认时暂停并留下原载荷', async () => {
  const session = setup()

  session.generate.mockImplementationOnce(async (publish) => {
    publish(generated)

    throw Error('offline')
  })

  session.save.mockRejectedValueOnce(Error('timeout'))

  expect(await session.run()).toMatchObject({
    kind: 'paused',
    pending: {
      parts: [
        ...generated,
        { type: 'text', text: expect.stringContaining('offline') },
      ],
    },
  })

  expect(session.save).toHaveBeenCalledOnce()
})

it('在首个片段前取消不写空消息，换账户时不向新账户落库', async () => {
  const session = setup()

  session.controller.abort()
  expect(await session.run()).toMatchObject({ kind: 'interrupted' })
  expect(session.generate).not.toHaveBeenCalled()
  expect(session.save).not.toHaveBeenCalled()

  const switched = setup()

  switched.currentOwner.mockReturnValue(false)
  expect(await switched.run()).toMatchObject({ kind: 'paused', pending: final })
  expect(switched.save).not.toHaveBeenCalled()
})

it.each([
  { id: 'other' },
  { conversationId: 'other' },
  { userId: 'other' },
  { replyTo: 'different-question' },
  { role: 'user' as const },
])('不接收目标不匹配的回执 %j', async (patch) => {
  const session = setup()

  session.save.mockResolvedValueOnce({ ...final, ...patch })
  expect(await session.run()).toMatchObject({ kind: 'paused', pending: final })
  expect(session.save).toHaveBeenCalledOnce()
})
