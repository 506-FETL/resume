import useUserStore from '@/modules/identity/store'
import {
  installComposerSessions,
  switchDraft,
  moveDraft,
} from './sessions/composer-sessions'
import { createConversationStorage } from './sessions/storage'
import { getThread, saveThread } from '../application/conversation-history'
import type {
  AssistantLayoutMode,
  CanvasTabKey,
} from './preferences/preferences'
import type { Confirmation } from '@/modules/assistant/contracts/confirmation'
import type { ComposerSlice } from './slices/composer-slice'
import type {
  AiMessage,
  AiMessagePart,
} from '@/modules/assistant/contracts/types'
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

const currentOwner = () => useUserStore.getState().currentUser?.id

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

export interface AssistantStore extends ComposerSlice {
  historicalMatch: AiMessage | null
  activeConversationId: string | null
  bootstrapError: {
    message: string
    conversationId: string | null
    preserveView?: boolean
  } | null
  streaming: boolean
  streamingParts: AiMessagePart[]
  pendingConfirm: Confirmation | null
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
  previewResumeId: string | null
  // undefined 表示首屏仍待选择会话，null 表示当前视图已经就绪。
  pendingConversationId: string | null | undefined
  targetMessageId: string | null
  abortController: AbortController | null

  setActiveConversationId: (id: string) => void
  setConversationView: (
    conversationId: string | null,
    options?: {
      targetMessageId?: string | null
      historicalMatch?: AiMessage | null
    },
  ) => void
  appendMessage: (msg: AiMessage) => void
  replaceMessage: (id: string, msg: AiMessage) => void
  removeMessage: (id: string) => void
  setStreaming: (value: boolean) => void
  setStreamingParts: (parts: AiMessagePart[]) => void
  setPendingConfirm: (p: AssistantStore['pendingConfirm']) => void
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
  setPreviewResumeId: (id: string | null) => void
  setTargetMessageId: (id: string | null) => void
  reset: () => void
}

function updateMessages(
  id: string | null,
  change: (list: AiMessage[]) => AiMessage[],
) {
  const page = getThread(id)

  saveThread(id, { ...page, messages: change(page.messages) })
}

const useAssistantStore = create<AssistantStore>()((set, get, api) => ({
  ...createComposerSlice(set, get, api),
  ...switchDraft(currentOwner(), null),
  activeConversationId: null,
  historicalMatch: null,
  bootstrapError: null,
  streaming: false,
  streamingParts: [],
  pendingConfirm: null,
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
  previewResumeId: null,
  pendingConversationId: undefined,
  targetMessageId: null,
  abortController: null,

  setActiveConversationId: (id) => {
    const state = get()

    moveDraft(currentOwner(), id, state)
    saveThread(id, getThread(null))
    saveThread(null, { messages: [], hasMore: false })

    set({
      activeConversationId: id,
      queuedMessages: state.queuedMessages.map((item) => ({
        ...item,
        conversationId: id,
      })),
      composerSkillIds: [],
    })
  },
  setConversationView: (conversationId, options) =>
    set((state) => ({
      ...(state.activeConversationId === conversationId &&
      state.pendingConversationId !== undefined
        ? {}
        : switchDraft(currentOwner(), conversationId, state)),
      activeConversationId: conversationId,
      bootstrapError: null,
      pendingConfirm:
        state.activeConversationId === conversationId
          ? state.pendingConfirm
          : null,
      targetMessageId: options?.targetMessageId ?? null,
      historicalMatch: options?.historicalMatch ?? null,
      pendingConversationId: null,
      composerSkillIds: [],
      explicitPreviewResumeId: null,
      annotationTarget: null,
    })),
  appendMessage: (msg) =>
    updateMessages(get().activeConversationId, (list) => [...list, msg]),
  replaceMessage: (id, msg) =>
    updateMessages(get().activeConversationId, (list) =>
      list.map((previous) =>
        previous.id === id &&
        (previous.revision ?? 0) <= (msg.revision ?? Infinity)
          ? msg
          : previous,
      ),
    ),
  removeMessage: (id) =>
    updateMessages(get().activeConversationId, (list) =>
      list.filter((message) => message.id !== id),
    ),
  setStreaming: (value) => set({ streaming: value }),
  setStreamingParts: (parts) => set({ streamingParts: parts }),
  setPendingConfirm: (p) => set({ pendingConfirm: p }),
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
  setPreviewResumeId: (id) => set({ previewResumeId: id }),
  setTargetMessageId: (id) => set({ targetMessageId: id }),
  reset: () =>
    set((state) => ({
      ...switchDraft(currentOwner(), null, state),
      activeConversationId: null,
      bootstrapError: null,
      streaming: false,
      streamingParts: [],
      composerSkillIds: [],
      streamingUsage: null,
      pendingConversationId: null,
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
    streamingParts: [],
    streamingUsage: null,
    queuePaused: true,
    runPhase: state.abortController ? 'settling' : 'idle',
  })
}

export default useAssistantStore

export { readStoredBoolean, writeStoredBoolean }

const dispose = installComposerSessions(useAssistantStore, currentOwner)

if (import.meta.hot) import.meta.hot.dispose(dispose)

export const {
  readLastConversationId,
  writeLastConversationId,
  clearLastConversationId,
} = createConversationStorage(currentOwner)
