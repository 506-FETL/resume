import useUserStore from '@/modules/identity/store'
import {
  installComposerSessions,
  updateConversationDraft as updateDraft,
} from './sessions/composer-sessions'
import { createConversationStorage } from './sessions/storage'
import { createHistorySlice, type HistorySlice } from './slices/history-slice'
import type {
  AssistantLayoutMode,
  CanvasTabKey,
} from './preferences/preferences'
import type { Confirmation } from '@/modules/assistant/contracts/confirmation'
import type { ComposerSlice } from './slices/composer-slice'
import type {
  AiConversation,
  AiMessage,
  AiMessagePart,
} from '@/modules/assistant/contracts/types'
import type { MessageCursor } from '@/modules/assistant/contracts/history'
import { create } from 'zustand'
import {
  ASSISTANT_CANVAS_STORAGE_KEY,
  ASSISTANT_CANVAS_TAB_PINNED_STORAGE_KEY,
  ASSISTANT_CANVAS_TAB_STORAGE_KEY,
  ASSISTANT_CANVAS_WIDTH_STORAGE_KEY,
  ASSISTANT_DEEP_THINKING_STORAGE_KEY,
  ASSISTANT_WINTER_SCENE_STORAGE_KEY,
  CANVAS_MAX_WIDTH,
  CANVAS_MIN_WIDTH,
  CANVAS_TABS,
} from './preferences/preferences'
import { readStoredBoolean, writeStoredBoolean } from './sessions/storage'
import { readAssistantCanvasPreferences } from './preferences/canvas-preferences'
import { createComposerSlice } from './slices/composer-slice'
import { recordAssistantRunPhase } from './run-history'

const initialCanvasPreferences = readAssistantCanvasPreferences()

// 本轮 token 用量（输入/输出/合计），用于会话层轻量展示成本
export interface TokenUsage {
  input: number
  output: number
  total: number
}

function readStoredCanvasTab(): CanvasTabKey {
  try {
    const raw = localStorage.getItem(ASSISTANT_CANVAS_TAB_STORAGE_KEY)

    if (raw && (CANVAS_TABS as readonly string[]).includes(raw))
      return raw as CanvasTabKey
  } catch {}

  return 'resume'
}

export interface AssistantStore extends ComposerSlice, HistorySlice {
  conversations: AiConversation[]
  activeConversationId: string | null
  messages: AiMessage[]
  initializing: boolean
  bootstrapError: {
    message: string
    conversationId: string | null
    preserveView?: boolean
  } | null
  bootstrapAttempt: number
  bootstrapGeneration: number | null
  streaming: boolean
  streamingText: string
  streamingParts: AiMessagePart[]
  pendingConfirm: Confirmation | null
  hasMoreMessages: boolean
  loadingOlder: boolean
  oldestMessageCursor: MessageCursor | null
  loadingConversations: boolean
  loadingMessages: boolean
  searchOpen: boolean
  deepThinking: boolean
  winterScene: boolean
  canvasOpen: boolean
  layoutMode: AssistantLayoutMode
  availableWidth: number
  setAssistantLayout: (mode: AssistantLayoutMode, width: number) => void
  canvasWidth: number
  canvasMobileOpen: boolean
  canvasActiveTab: CanvasTabKey
  canvasTabPinned: boolean
  usageByMessageId: Record<string, TokenUsage>
  streamingUsage: TokenUsage | null
  contextCompaction: {
    conversationId: string
    viewVersion: number
    messageCount: number
  } | null
  canvasRefreshTick: number
  previewResumeId: string | null
  pendingConversationId: string | null
  conversationLoadRequestId: string | null
  conversationViewVersion: number
  targetMessageId: string | null
  abortController: AbortController | null
  inFlightConversationIds: Record<string, true>

  setActiveConversationId: (id: string | null) => void
  setConversationView: (
    conversationId: string | null,
    messages: AiMessage[],
    options?: {
      targetMessageId?: string | null
      hasMore?: boolean
      historicalMatch?: AiMessage | null
    },
  ) => void
  prependOlderMessages: (older: AiMessage[], hasMore: boolean) => void
  setLoadingOlder: (v: boolean) => void
  setMessages: (list: AiMessage[]) => void
  appendMessage: (msg: AiMessage) => void
  replaceMessage: (id: string, msg: AiMessage) => void
  removeMessage: (id: string) => void
  setStreaming: (value: boolean) => void
  setStreamingText: (text: string) => void
  setStreamingParts: (parts: AiMessagePart[]) => void
  setPendingConfirm: (p: AssistantStore['pendingConfirm']) => void
  setInitializing: (value: boolean) => void
  setLoadingConversations: (value: boolean) => void
  setLoadingMessages: (value: boolean) => void
  setSearchOpen: (open: boolean) => void
  setDeepThinking: (v: boolean) => void
  setWinterScene: (v: boolean) => void
  setCanvasOpen: (v: boolean) => void
  setCanvasWidth: (px: number) => void
  setCanvasMobileOpen: (v: boolean) => void
  setCanvasActiveTab: (tab: CanvasTabKey) => void
  requestCanvasTab: (tab: CanvasTabKey) => void
  setCanvasTabPinned: (v: boolean) => void
  setUsageForMessage: (id: string, usage: TokenUsage) => void
  setStreamingUsage: (usage: TokenUsage | null) => void
  bumpCanvasRefresh: () => void
  setPreviewResumeId: (id: string | null) => void
  setTargetMessageId: (id: string | null) => void
  setAbortController: (controller: AbortController | null) => void
  beginConversationRun: (conversationId: string) => void
  finishConversationRun: (conversationId: string) => void
  reset: () => void
}

const useAssistantStore = create<AssistantStore>()((set, get, api) => ({
  ...createComposerSlice(set, get, api),
  ...createHistorySlice(set),
  conversations: [],
  activeConversationId: null,
  messages: [],
  initializing: true,
  bootstrapError: null,
  bootstrapAttempt: 0,
  bootstrapGeneration: null,
  streaming: false,
  streamingText: '',
  streamingParts: [],
  pendingConfirm: null,
  hasMoreMessages: false,
  loadingOlder: false,
  oldestMessageCursor: null,
  loadingConversations: false,
  loadingMessages: false,
  searchOpen: false,
  deepThinking: readStoredBoolean(ASSISTANT_DEEP_THINKING_STORAGE_KEY, false),
  winterScene: readStoredBoolean(ASSISTANT_WINTER_SCENE_STORAGE_KEY, true),
  canvasOpen: initialCanvasPreferences.open,
  layoutMode: 'drawer',
  availableWidth: 0,
  setAssistantLayout: (layoutMode, availableWidth) =>
    set((state) => ({
      layoutMode,
      availableWidth,
      canvasMobileOpen: layoutMode === 'split' ? false : state.canvasMobileOpen,
    })),
  canvasWidth: initialCanvasPreferences.width,
  canvasMobileOpen: false,
  canvasActiveTab: readStoredCanvasTab(),
  canvasTabPinned: readStoredBoolean(
    ASSISTANT_CANVAS_TAB_PINNED_STORAGE_KEY,
    false,
  ),
  usageByMessageId: {},
  streamingUsage: null,
  contextCompaction: null,
  canvasRefreshTick: 0,
  previewResumeId: null,
  pendingConversationId: null,
  conversationLoadRequestId: null,
  conversationViewVersion: 0,
  targetMessageId: null,
  abortController: null,
  inFlightConversationIds: {},

  setActiveConversationId: (id) =>
    set((state) => ({
      activeConversationId: id,
      composerSkillIds:
        state.activeConversationId === id ? state.composerSkillIds : [],
    })),
  setConversationView: (conversationId, messages, options) =>
    set((state) => ({
      activeConversationId: conversationId,
      bootstrapError: null,
      pendingConfirm:
        state.activeConversationId === conversationId
          ? state.pendingConfirm
          : null,
      messages,
      targetMessageId: options?.targetMessageId ?? null,
      historicalMatch: options?.historicalMatch ?? null,
      olderMessagesError: false,
      hasMoreMessages: options?.hasMore ?? false,
      oldestMessageCursor: messages[0]
        ? { createdAt: messages[0].createdAt, id: messages[0].id }
        : null,
      loadingOlder: false,
      pendingConversationId: null,
      conversationLoadRequestId: null,
      loadingMessages: false,
      composerSkillIds: [],
      conversationViewVersion: state.conversationViewVersion + 1,
      contextCompaction: null,
      explicitPreviewResumeId: null,
      annotationTarget: null,
    })),
  prependOlderMessages: (older, hasMore) =>
    set((state) => ({
      messages: [...older, ...state.messages],
      historicalMatch: older.some(
        (item) => item.id === state.historicalMatch?.id,
      )
        ? null
        : state.historicalMatch,
      hasMoreMessages: hasMore,
      oldestMessageCursor: older[0]
        ? { createdAt: older[0].createdAt, id: older[0].id }
        : state.oldestMessageCursor,
      loadingOlder: false,
    })),
  setLoadingOlder: (v) => set({ loadingOlder: v }),
  setMessages: (list) => set({ messages: list }),
  appendMessage: (msg) =>
    set((state) => ({ messages: [...state.messages, msg] })),
  replaceMessage: (id, msg) =>
    set((state) => ({
      messages: state.messages.map((m) => {
        if (m.id !== id) return m
        if (
          m.revision !== undefined &&
          msg.revision !== undefined &&
          m.revision > msg.revision
        )
          return m

        return msg
      }),
    })),
  removeMessage: (id) =>
    set((state) => ({ messages: state.messages.filter((m) => m.id !== id) })),
  setStreaming: (value) => set({ streaming: value }),
  setStreamingText: (text) => set({ streamingText: text }),
  setStreamingParts: (parts) =>
    set((state) => ({
      streamingParts: parts,
      contextCompaction: parts.some((part) => part.type === 'context-usage')
        ? null
        : state.contextCompaction,
    })),
  setPendingConfirm: (p) => set({ pendingConfirm: p }),
  setInitializing: (value) => set({ initializing: value }),
  setLoadingConversations: (value) => set({ loadingConversations: value }),
  setLoadingMessages: (value) => set({ loadingMessages: value }),
  setSearchOpen: (open) => set({ searchOpen: open }),
  setDeepThinking: (v) => {
    writeStoredBoolean(ASSISTANT_DEEP_THINKING_STORAGE_KEY, v)
    set({ deepThinking: v })
  },
  setWinterScene: (v) => {
    writeStoredBoolean(ASSISTANT_WINTER_SCENE_STORAGE_KEY, v)
    set({ winterScene: v })
  },
  setCanvasOpen: (v) => {
    writeStoredBoolean(ASSISTANT_CANVAS_STORAGE_KEY, v)
    set({ canvasOpen: v })
  },
  setCanvasWidth: (px) => {
    const clamped = Math.min(
      CANVAS_MAX_WIDTH,
      Math.max(CANVAS_MIN_WIDTH, Math.round(px)),
    )

    try {
      localStorage.setItem(ASSISTANT_CANVAS_WIDTH_STORAGE_KEY, String(clamped))
    } catch {}

    set({ canvasWidth: clamped })
  },
  setCanvasMobileOpen: (v) => set({ canvasMobileOpen: v }),
  setCanvasActiveTab: (tab) => {
    try {
      localStorage.setItem(ASSISTANT_CANVAS_TAB_STORAGE_KEY, tab)
    } catch {}

    set({ canvasActiveTab: tab })
  },
  // 自动切换请求：tab 被固定时忽略，避免切换会话/新消息时自动跳走
  requestCanvasTab: (tab) =>
    set((state) => {
      if (state.canvasTabPinned) return {}

      try {
        localStorage.setItem(ASSISTANT_CANVAS_TAB_STORAGE_KEY, tab)
      } catch {}

      return { canvasActiveTab: tab }
    }),
  setCanvasTabPinned: (v) => {
    writeStoredBoolean(ASSISTANT_CANVAS_TAB_PINNED_STORAGE_KEY, v)
    set({ canvasTabPinned: v })
  },
  setUsageForMessage: (id, usage) =>
    set((state) => ({
      usageByMessageId: { ...state.usageByMessageId, [id]: usage },
    })),
  setStreamingUsage: (usage) => set({ streamingUsage: usage }),
  bumpCanvasRefresh: () =>
    set((state) => ({ canvasRefreshTick: state.canvasRefreshTick + 1 })),
  setPreviewResumeId: (id) => set({ previewResumeId: id }),
  setTargetMessageId: (id) => set({ targetMessageId: id }),
  setAbortController: (controller) => set({ abortController: controller }),
  beginConversationRun: (conversationId) =>
    set((state) => ({
      inFlightConversationIds: {
        ...state.inFlightConversationIds,
        [conversationId]: true,
      },
    })),
  finishConversationRun: (conversationId) =>
    set((state) => {
      if (!state.inFlightConversationIds[conversationId]) return {}

      const inFlightConversationIds = { ...state.inFlightConversationIds }

      delete inFlightConversationIds[conversationId]

      return { inFlightConversationIds }
    }),
  reset: () =>
    set((state) => ({
      activeConversationId: null,
      bootstrapError: null,
      messages: [],
      streaming: false,
      streamingText: '',
      streamingParts: [],
      composerSkillIds: [],
      streamingUsage: null,
      contextCompaction: null,
      pendingConversationId: null,
      conversationLoadRequestId: null,
      targetMessageId: null,
      canvasMobileOpen: false,
      // 固定后保持当前 tab，否则回到默认
      canvasActiveTab: state.canvasTabPinned ? state.canvasActiveTab : 'resume',
    })),
}))

export function cancelActiveAssistantRun(): void {
  const state = useAssistantStore.getState()

  if (state.pendingConfirm?.status === 'pending')
    state.pendingConfirm.resolve({ kind: 'reject' })

  state.abortController?.abort()

  useAssistantStore.setState({
    streaming: false,
    streamingText: '',
    streamingParts: [],
    streamingUsage: null,
    abortController: null,
    queuePaused: true,
    runPhase: state.abortController ? 'settling' : 'idle',
  })
}

useAssistantStore.subscribe((state, previous) => {
  if (state.runPhase !== previous.runPhase)
    recordAssistantRunPhase(state.runPhase)
})

export default useAssistantStore

export {
  getDraftRecoveryEpoch,
  reserveNewConversationDraft,
} from './sessions/composer-sessions'

export { readStoredBoolean, writeStoredBoolean }

export const getAssistantAccountGeneration = () =>
  useUserStore.getState().accountRevision

const currentOwner = () => useUserStore.getState().currentUser?.id

const dispose = installComposerSessions(
  useAssistantStore,
  currentOwner() ?? null,
  (listener) =>
    useUserStore.subscribe((state) =>
      listener(state.currentUser?.id ?? null, state.authStatus === 'anonymous'),
    ),
)

if (import.meta.hot) import.meta.hot.dispose(dispose)

export const updateConversationDraft = updateDraft.bind(null, currentOwner)

export const {
  readLastConversationId,
  writeLastConversationId,
  clearLastConversationId,
} = createConversationStorage(currentOwner)
