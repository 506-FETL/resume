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
import { clearAssistantDrafts } from '../sessions/draft-storage'

import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  upsertConversation,
  removeConversationLocal,
  getConversations,
  getThread,
  saveThread,
} from '../../application/conversation-history'

const state = store.getState
const ownerId = crypto.randomUUID()
const id = crypto.randomUUID()
const createdAt = '2026-10-01T00:00:00.000Z'

const conversation: AiConversation = {
  id,
  userId: ownerId,
  title: '历史',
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
  client.clear()
  localStorage.clear()
  sessionStorage.clear()
})

test('会话列表保留亚毫秒精度，合并重复项，删除非当前会话不清空消息', () => {
  upsertConversation(conversation)

  upsertConversation({
    ...conversation,
    id: 'other',
    updatedAt: '2026-10-01T00:00:00.000901Z',
  })

  upsertConversation({
    ...conversation,
    title: '改名',
    updatedAt: '2026-10-01T00:00:00.000902Z',
  })

  expect(getConversations().map((c) => c.title)).toEqual(['改名', '历史'])
  state().setConversationView(id)
  saveThread(id, { messages: [first], hasMore: false })
  removeConversationLocal('other')
  expect(getThread(id).messages).toEqual([first])
  removeConversationLocal(id)
  expect(getThread(id).messages).toEqual([])
})

test('更新本地消息后读取同一份会话记录', () => {
  state().setConversationView(id)
  saveThread(id, { messages: [first, second], hasMore: false })
  state().removeMessage(first.id)
  state().appendMessage(first)

  state().replaceMessage(second.id, {
    ...second,
    parts: [{ type: 'text', text: '更正' }],
  })

  expect(getThread(id).messages[0].parts).toEqual([
    { type: 'text', text: '更正' },
  ])
})

test('最后一次会话按账号存储，忽略全局旧键，条件清除不会覆盖其他会话', () => {
  localStorage.setItem(ASSISTANT_LAST_CONVERSATION_STORAGE_KEY, id)
  expect(readLastConversationId()).toBeNull()
  writeLastConversationId(id)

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

test('停止生成清空临时输出并暂停队列，中止当前请求', () => {
  const controller = new AbortController()

  store.setState({ abortController: controller })
  state().setStreaming(true)
  state().setStreamingParts([{ type: 'text', text: '输出' }])
  cancelActiveAssistantRun()
  expect(controller.signal.aborted).toBe(true)

  expect(state()).toMatchObject({
    streaming: false,
    streamingParts: [],
    queuePaused: true,
    runPhase: 'settling',
  })
})

test('退出只清理该账户的草稿', () => {
  state().setConversationView(id)
  state().setComposerDraft('待发送')

  const other = 'assistant-draft-v1:other:' + id

  sessionStorage.setItem(other, 'other')
  clearAssistantDrafts(ownerId)

  expect(
    sessionStorage.getItem('assistant-draft-v1:' + ownerId + ':' + id),
  ).toBeNull()

  expect(sessionStorage.getItem(other)).toBe('other')
})

test('分配会话后保留正在输入的下一条草稿，切回空白会话时隔离', () => {
  state().setComposerDraft('下一条')
  state().setActiveConversationId(id)
  expect(state().composerDraft).toBe('下一条')
  state().setConversationView(null)
  expect(state().composerDraft).toBe('')
  state().setConversationView(id)
  expect(state().composerDraft).toBe('下一条')
})

test('输入保存文字和引用，存储空间不足时仍可在当前会话继续输入', () => {
  state().setConversationView(id)

  const key = 'assistant-draft-v1:' + ownerId + ':' + id

  state().setComposerDraft('简历')

  expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual({
    composerDraft: '简历',
    composerReferences: [],
  })

  const write = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementationOnce(() => {
      throw new DOMException('已满', 'QuotaExceededError')
    })

  state().setComposerDraft('第二稿')
  expect(state().composerDraft).toEqual('第二稿')
  write.mockRestore()
  state().setComposerDraft('')
  expect(sessionStorage.getItem(key)).toBeNull()
})

test('切换画布或更新流式正文不重写输入框，切换会话保留未发送的草稿', () => {
  state().setConversationView(id)

  const writes = vi.spyOn(Storage.prototype, 'setItem')
  const key = `assistant-draft-v1:${ownerId}:${id}`

  try {
    state().setComposerDraft('未发送')
    store.setState({ streamingParts: [{ type: 'text', text: '输出中' }] })
    store.setState({ canvasOpen: true })
    state().setConversationView(crypto.randomUUID())
    state().setConversationView(id)
    expect(state().composerDraft).toBe('未发送')
    expect(writes.mock.calls.filter(([k]) => k === key)).toHaveLength(1)
  } finally {
    writes.mockRestore()
  }
})
