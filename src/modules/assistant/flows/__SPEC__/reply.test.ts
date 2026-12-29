// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'
import type { AgentRunOptions } from '@/modules/assistant/application/agent/agent-loop/types'
import type {
  AiMessage,
  AiMessagePart,
} from '@/modules/assistant/contracts/types'
import {
  recoverAssistantReply,
  refreshConversation,
  runAssistantReply,
} from '../reply'

const api = vi.hoisted(() => ({
  runAgent: vi.fn<(options: AgentRunOptions) => Promise<AiMessagePart[]>>(),
  insertMessage:
    vi.fn<
      (
        id: string,
        row: Pick<AiMessage, 'id' | 'parts' | 'role'>,
        current: (owner: string) => boolean,
      ) => Promise<AiMessage>
    >(),
  updateConversation: vi.fn(),
}))

vi.mock('@/modules/assistant/application/conversations-service', () => api)
vi.mock('@/modules/assistant/flows/tools/register', () => api)

vi.mock('@/modules/assistant/flows/user-context', () => ({
  buildUserContext: async () => ({ instructions: '', data: {} }),
}))

vi.mock('@/modules/assistant/flows/conversation', () => ({
  prepareConversationContext: async () => ({
    messages: [{ id: 'question', role: 'user', parts: [] }],
    sources: [],
    compactionFailed: false,
  }),
}))

vi.mock('@/modules/experience/adapters/remote/api', () => ({
  getExperienceRelations: vi.fn(),
  setExperienceRelations: vi.fn(),
}))

vi.mock('@/modules/experience/adapters/remote/read-metadata', () => ({
  readExperienceSourceMetadata: vi.fn(),
}))

const message: AiMessage = {
  userId: 'owner',
  role: 'assistant',
  conversationId: 'thread',
  id: 'answer',
  replyTo: 'question',
  createdAt: '2026-12-22T12:00:00Z',
  parts: [{ type: 'text', text: '已处理' }],
}

function start() {
  const events = {
    onGenerating: vi.fn(),
    onSaving: vi.fn(),
    onParts: vi.fn(),
    onLinked: vi.fn(),
    currentOwner: vi.fn(() => true),
  }

  const task = runAssistantReply(
    {
      ownerId: 'owner',
      messageId: 'answer',
      replyTo: 'question',
      conversationId: 'thread',
      targetResumeId: 'resume',
      thinking: false,
      signal: new AbortController().signal,
      frozenSources: [],
      references: [],
    },
    events,
  )

  return { task, events }
}

beforeEach(() => {
  vi.resetAllMocks()

  api.runAgent.mockImplementation(async ({ callbacks }) => {
    callbacks?.onParts?.(message.parts)

    callbacks?.onContextUsage?.({
      type: 'context-usage',
      estimated: true,
      inputTokens: 10,
      model: 'model',
      sourceFingerprint: '[]',
    })

    return message.parts
  })

  api.insertMessage.mockResolvedValue(message)
})

it('将本轮目标与上下文反馈交给生成器，用返回的最终消息持久化', async () => {
  const { task, events } = start()

  expect(await task).toEqual({ kind: 'complete', saved: message })
  expect(events.onGenerating).toHaveBeenCalledOnce()
  expect(events.onSaving).toHaveBeenCalledOnce()

  expect(events.onParts).toHaveBeenLastCalledWith([
    ...message.parts,
    expect.objectContaining({ inputTokens: 10 }),
  ])

  expect(api.runAgent.mock.calls[0][0].target).toEqual({
    conversationId: 'thread',
    ownerId: 'owner',
    resumeId: 'resume',
  })

  const [thread, row, accepts] = api.insertMessage.mock.calls[0]

  expect(thread).toBe('thread')

  expect(row).toEqual({
    role: 'assistant',
    id: 'answer',
    replyTo: 'question',
    parts: message.parts,
  })

  expect(accepts('other')).toBe(false)
  expect(accepts('owner')).toBe(true)
  events.currentOwner.mockReturnValue(false)
  expect(accepts('owner')).toBe(false)
})

it('恢复时核对原消息，刷新会话标题和排序均不重新生成', async () => {
  expect(await recoverAssistantReply(message, () => true)).toEqual(message)
  await refreshConversation('thread', 'answer', '新标题')
  await refreshConversation('thread', 'answer')

  expect(api.updateConversation).toHaveBeenCalledWith('thread', {
    title: '新标题',
    kind: 'finish',
    replyId: 'answer',
  })

  expect(api.updateConversation).toHaveBeenLastCalledWith('thread', {
    kind: 'finish',
    replyId: 'answer',
    title: undefined,
  })

  expect(api.runAgent).not.toHaveBeenCalled()
  expect(api.insertMessage).toHaveBeenCalledOnce()
})
