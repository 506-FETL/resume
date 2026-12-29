// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type {
  AiConversation,
  AiMessage,
} from '@/modules/assistant/contracts/types'
import user, { type SupabaseUser } from '@/modules/identity/store'
import store, { cancelActiveAssistantRun } from '@/modules/assistant/store'
import {
  clearLastConversationId,
  readLastConversationId,
  writeLastConversationId,
  readStoredBoolean,
  writeStoredBoolean,
} from '@/modules/assistant/store'
import {
  ASSISTANT_LAST_CONVERSATION_STORAGE_KEY,
  CANVAS_MAX_WIDTH,
  CANVAS_MIN_WIDTH,
} from '../preferences/preferences'
import { createSequentialRunner } from '../../application/run/sequential-runner'
import {
  executeAssistantRun,
  getAssistantRun,
  getAssistantRunEvents,
  recordAssistantRunCompaction,
  recordAssistantRunToolResult,
} from '../../flows/tools/assistant-run'
import {
  getAssistantAccountGeneration,
  reserveNewConversationDraft,
  updateConversationDraft,
} from '@/modules/assistant/store'

const state = store.getState
const ownerId = crypto.randomUUID()
const id = crypto.randomUUID()
const createdAt = '2026-10-01T00:00:00.000Z'

const conversation: AiConversation = {
  id,
  userId: ownerId,
  title: '历史',
  metadataRevision: 0,
  cloudResumeId: null,
  resumeId: null,
  createdAt,
  updatedAt: createdAt,
}

const first: AiMessage = {
  id: 'first',
  conversationId: id,
  userId: ownerId,
  role: 'user',
  parts: [],
  createdAt,
}

const second = { ...first, id: 'second' }

const login = (id: string) =>
  user.getState().setCurrentUser({ id } as SupabaseUser)

beforeEach(() => {
  login(ownerId)
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  store.setState(store.getInitialState(), true)
  localStorage.clear()
  sessionStorage.clear()
})

test('会话列表保留亚毫秒精度，合并重复项，删除非当前会话不清空消息', () => {
  state().setConversations([conversation])

  state().upsertConversation({
    ...conversation,
    id: 'other',
    updatedAt: '2026-10-01T00:00:00.000901Z',
  })

  state().upsertConversation({
    ...conversation,
    title: '改名',
    updatedAt: '2026-10-01T00:00:00.000902Z',
  })

  expect(state().conversations.map((c) => c.title)).toEqual(['改名', '历史'])
  state().setConversationView(id, [first])
  state().removeConversationLocal('other')
  expect(state().messages).toEqual([first])
  state().removeConversationLocal(id)
  expect(state()).toMatchObject({ messages: [], activeConversationId: null })
})

test('从检索结果加载更早消息后清除重复定位，维护最早游标和会话草稿', () => {
  state().setConversationView(id, [second], {
    historicalMatch: first,
    hasMore: true,
    targetMessageId: 'first',
  })

  state().setLoadingOlder(true)
  state().prependOlderMessages([first], false)

  expect(state()).toMatchObject({
    messages: [first, second],
    loadingOlder: false,
    historicalMatch: null,
    oldestMessageCursor: { id: 'first' },
    hasMoreMessages: false,
  })

  state().removeMessage(first.id)
  state().appendMessage(first)

  state().replaceMessage(second.id, {
    ...second,
    parts: [{ type: 'text', text: '更正' }],
  })

  expect(state().messages[0].parts).toEqual([{ type: 'text', text: '更正' }])

  const epoch = getAssistantAccountGeneration()

  updateConversationDraft(
    store,
    ownerId,
    id,
    () => ({ composerDraft: '本轮' }),
    epoch,
  )

  updateConversationDraft(
    store,
    ownerId,
    id,
    () => ({ composerDraft: '旧草稿' }),
    epoch - 1,
  )

  expect(state().composerDraft).toBe('本轮')
})

test('最后一次会话按账号存储，旧版本迁移和条件清除不会覆盖其他会话', () => {
  localStorage.setItem(ASSISTANT_LAST_CONVERSATION_STORAGE_KEY, id)
  expect(readLastConversationId()).toBeNull()
  expect(readLastConversationId(true)).toBe(id)
  writeLastConversationId(id)

  expect(
    localStorage.getItem(ASSISTANT_LAST_CONVERSATION_STORAGE_KEY),
  ).toBeNull()

  clearLastConversationId('old')
  expect(readLastConversationId()).toBe(id)
  login('other')
  expect(readLastConversationId()).toBeNull()
  login(ownerId)
  clearLastConversationId(id)
  expect(readLastConversationId()).toBeNull()
  writeStoredBoolean('p', true)
  expect(readStoredBoolean('p', false)).toBe(true)
})

test('固定的偏好在会话重置后保留，宽度限制在支持范围', () => {
  state().setCanvasWidth(0)
  expect(state().canvasWidth).toBe(CANVAS_MIN_WIDTH)
  state().setCanvasWidth(9999)
  expect(state().canvasWidth).toBe(CANVAS_MAX_WIDTH)
  state().setCanvasActiveTab('board')
  state().setCanvasTabPinned(true)
  state().requestCanvasTab('resume')
  state().reset()
  expect(state().canvasActiveTab).toBe('board')
  state().setCanvasTabPinned(false)
  state().requestCanvasTab('changes')
  expect(state().canvasActiveTab).toBe('changes')
})

test('停止生成清空临时输出并暂停队列，其他会话的运行记录不变', () => {
  const controller = new AbortController()

  state().beginConversationRun('a')
  state().beginConversationRun('b')
  state().setAbortController(controller)
  state().setStreaming(true)
  state().setStreamingText('输出')
  state().setStreamingParts([{ type: 'text', text: '输出' }])
  cancelActiveAssistantRun()
  expect(controller.signal.aborted).toBe(true)

  expect(state()).toMatchObject({
    streaming: false,
    streamingText: '',
    streamingParts: [],
    queuePaused: true,
    runPhase: 'settling',
  })

  state().finishConversationRun('a')
  expect(state().inFlightConversationIds).toEqual({ b: true })
})

test('并发调用共享完成信号，失败释放执行锁', async () => {
  const runner = createSequentialRunner()

  const work = vi
    .fn()
    .mockRejectedValueOnce(Error('失败'))
    .mockResolvedValue(undefined)

  const initial = runner.start(work)

  expect(runner.start(work)).toBe(initial)
  expect(runner.busy).toBe(true)
  await expect(runner.settled()).rejects.toThrow('失败')
  expect(runner.busy).toBe(false)
  await runner.start(work)
  expect(work).toHaveBeenCalledTimes(2)
})

test('运行事件记录工具结果、压缩及最终状态，失败释放当前任务', async () => {
  const identity = {
    ownerId,
    accountGeneration: 1,
    conversationId: id,
    submissionId: 'input',
    targetResumeId: null,
  }

  await executeAssistantRun(identity, async (run) => {
    expect(getAssistantRun()).toBe(run)

    recordAssistantRunCompaction({
      scope: 'step',
      phase: 'complete',
      messageCount: 1,
      estimatedTokens: 21,
    })

    recordAssistantRunToolResult({
      toolName: 'read',
      toolCallId: '1',
      state: 'result',
    })

    return 'paused'
  })

  expect(
    getAssistantRunEvents()
      .slice(-3)
      .map((e) => e.phase),
  ).toEqual(['compacting', 'generating', 'paused'])

  await expect(
    executeAssistantRun(identity, async () => {
      throw Error('中断')
    }),
  ).rejects.toThrow('中断')

  expect(getAssistantRun()).toBeNull()
  expect(getAssistantRunEvents().at(-1)?.phase).toBe('failed')
})

test('首条消息分配会话后草稿跟随目标，离开后的回执只改原会话，退出后旧回执失效', () => {
  const target = crypto.randomUUID()
  const next = crypto.randomUUID()
  const epoch = getAssistantAccountGeneration()

  state().setComposerDraft('首次提问')
  reserveNewConversationDraft(store, ownerId, target)
  state().setConversationView(target, [])
  expect(state().composerDraft).toBe('首次提问')
  state().setConversationView(null, [])
  expect(state().composerDraft).toBe('')
  state().setConversationView(next, [])
  state().setComposerDraft('第二次提问')

  updateConversationDraft(
    store,
    ownerId,
    target,
    () => ({ composerDraft: '仅供重试' }),
    epoch,
  )

  expect(state().composerDraft).toBe('第二次提问')
  state().setConversationView(target, [])
  expect(state().composerDraft).toBe('仅供重试')

  user.getState().setCurrentUser(null)
  expect(getAssistantAccountGeneration()).toBeGreaterThan(epoch)
  login(ownerId)

  updateConversationDraft(
    store,
    ownerId,
    target,
    () => ({ composerDraft: '迟到的回执' }),
    epoch,
  )

  state().setConversationView(target, [])
  expect(state().composerDraft).toBe('')
})

test('连续输入合并写入，页面隐藏前落盘，回复和工具回执仅留在本页', () => {
  vi.useFakeTimers()

  const write = vi.spyOn(Storage.prototype, 'setItem')

  try {
    state().setConversationView(id, [])
    state().setComposerDraft('简')
    state().setComposerDraft('简历')
    store.setState({ pendingAssistantWrite: { ...first, role: 'assistant' } })
    expect(write).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('pagehide'))
    expect(write).toHaveBeenCalledOnce()

    const saved = JSON.parse(write.mock.calls[0][1])

    expect(saved).toEqual({ composerDraft: '简历', composerReferences: [] })
    state().setConversationView(null, [])
    state().setConversationView(id, [])
    expect(state().pendingAssistantWrite?.id).toBe(first.id)
    state().setComposerDraft('简历更新')
    vi.advanceTimersByTime(500)
    expect(write).toHaveBeenCalledTimes(2)
  } finally {
    write.mockRestore()
    vi.useRealTimers()
  }
})

test('本会话存储失败时保留内存草稿，恢复写入后清除失败提示，其他账号看不到内容', () => {
  const target = crypto.randomUUID()

  state().setConversationView(target, [])

  const write = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new DOMException('已满', 'QuotaExceededError')
    })

  try {
    state().setComposerDraft('本地待发')
    window.dispatchEvent(new Event('pagehide'))
    expect(state().draftStorageFailed).toBe(true)
    login(crypto.randomUUID())
    state().setConversationView(target, [])
    expect(state().composerDraft).toBe('')
  } finally {
    write.mockRestore()
  }

  login(ownerId)
  state().setConversationView(target, [])
  expect(state().composerDraft).toBe('本地待发')
  state().setComposerDraft('恢复后待发')
  window.dispatchEvent(new Event('pagehide'))
  expect(state().draftStorageFailed).toBe(false)

  expect(
    JSON.parse(
      sessionStorage.getItem(`assistant-draft-v1:${ownerId}:${target}`)!,
    ),
  ).toMatchObject({ composerDraft: '恢复后待发' })
})

test('切换画布或更新流式正文不重写输入框，切换会话保留未发送的草稿', () => {
  state().setConversationView(id, [])

  const writes = vi.spyOn(Storage.prototype, 'setItem')
  const key = `assistant-draft-v1:${ownerId}:${id}`

  try {
    state().setComposerDraft('未发送')
    store.setState({ streamingText: '输出中' })
    store.setState({ canvasOpen: true })
    state().setConversationView(crypto.randomUUID(), [])
    state().setConversationView(id, [])
    expect(state().composerDraft).toBe('未发送')
    expect(writes.mock.calls.filter(([k]) => k === key)).toHaveLength(1)
  } finally {
    writes.mockRestore()
  }
})
