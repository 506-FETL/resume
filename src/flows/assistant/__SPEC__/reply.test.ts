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
  touchConversation: vi.fn(),
  updateConversation: vi.fn(),
}))

vi.mock('@/composition/assistant/conversations', () => api)
vi.mock('@/flows/assistant/tools/register', () => api)

vi.mock('@/flows/assistant/user-context', () => ({
  buildUserContext: async () => ({ instructions: '', data: {} }),
}))

vi.mock('@/flows/assistant/conversation', () => ({
  prepareConversationContext: async () => ({
    messages: [],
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
  expect(row).toEqual({ role: 'assistant', id: 'answer', parts: message.parts })
  expect(accepts('other')).toBe(false)
  expect(accepts('owner')).toBe(true)
  events.currentOwner.mockReturnValue(false)
  expect(accepts('owner')).toBe(false)
})

it('恢复时核对原消息，刷新会话标题和排序均不重新生成', async () => {
  expect(await recoverAssistantReply(message, () => true)).toEqual(message)
  await refreshConversation('thread', '新标题')
  await refreshConversation('thread')

  expect(api.updateConversation).toHaveBeenCalledWith('thread', {
    title: '新标题',
  })

  expect(api.touchConversation).toHaveBeenCalledWith('thread')
  expect(api.runAgent).not.toHaveBeenCalled()
  expect(api.insertMessage).toHaveBeenCalledOnce()
})
