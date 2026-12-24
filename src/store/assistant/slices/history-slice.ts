import type { StoreApi } from 'zustand'
import type {
  AiConversation,
  AiMessage,
} from '@/modules/assistant/contracts/types'
import type { ConversationCursor } from '@/modules/assistant/contracts/history'
import type { AssistantStore } from '../state'

export interface HistorySlice {
  nextConversationCursor: ConversationCursor | null
  loadingMoreConversations: boolean
  conversationListError: boolean
  olderMessagesError: boolean
  historicalMatch: AiMessage | null
  setConversations: (list: AiConversation[]) => void
  upsertConversation: (
    conv: AiConversation,
    change?: 'binding' | 'metadata',
  ) => void
  removeConversationLocal: (id: string) => void
}

export function mergeConversations(
  current: AiConversation[],
  incoming: AiConversation[],
  binding = false,
) {
  const byId = new Map(current.map((item) => [item.id, item]))

  for (const item of incoming) {
    const previous = byId.get(item.id)

    if (previous && previous.metadataRevision > item.metadataRevision) continue

    // 继续沿用设备上的离线选择，直到明确切换或云端绑定发生改变。
    const keepLocal =
      !binding &&
      previous &&
      previous.resumeId !== previous.cloudResumeId &&
      previous.cloudResumeId === item.cloudResumeId

    byId.set(
      item.id,
      keepLocal ? { ...item, resumeId: previous.resumeId } : item,
    )
  }

  // 数据库统一返回 UTC 时间，保留毫秒以后的精度，同一时间按主键倒序。
  return [...byId.values()].sort((left, right) => {
    if (left.updatedAt !== right.updatedAt)
      return left.updatedAt > right.updatedAt ? -1 : 1

    return right.id.localeCompare(left.id)
  })
}

export function createHistorySlice(
  set: StoreApi<AssistantStore>['setState'],
): HistorySlice {
  return {
    nextConversationCursor: null,
    loadingMoreConversations: false,
    olderMessagesError: false,
    conversationListError: false,
    historicalMatch: null,
    setConversations: (list) => set({ conversations: list }),
    upsertConversation: (conv, change) =>
      set((state) => {
        // 元数据比删除回执晚到时，不能把已删除的会话插回列表。
        if (change && !state.conversations.some((item) => item.id === conv.id))
          return state

        return {
          conversations: mergeConversations(
            state.conversations,
            [conv],
            change === 'binding',
          ),
        }
      }),
    removeConversationLocal: (id) =>
      set((state) => ({
        conversations: state.conversations.filter((c) => c.id !== id),
        activeConversationId:
          state.activeConversationId === id ? null : state.activeConversationId,
        messages: state.activeConversationId === id ? [] : state.messages,
        composerSkillIds:
          state.activeConversationId === id ? [] : state.composerSkillIds,
      })),
  }
}
