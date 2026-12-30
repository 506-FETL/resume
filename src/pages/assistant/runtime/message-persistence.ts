import type {
  AiMessage,
  PendingMessageUpdate,
} from '@/modules/assistant/contracts/types'
import { invalidateCanvasSnapshot } from '../hooks/canvas/canvas-resources'
import { toast } from 'sonner'
import {
  updateMessage,
  getHistoricalMessage,
  listMessages,
} from '@/modules/assistant/application/conversations-service'
import { MessageBranchConflict } from '@/modules/assistant/contracts/history'
import useUserStore from '@/modules/identity/store'
import useAssistantStore from '@/modules/assistant/store'
import {
  getAssistantAccountGeneration,
  updateConversationDraft,
} from '@/modules/assistant/store'

function isCurrent(message: AiMessage, epoch: number) {
  return (
    useUserStore.getState().currentUser?.id === message.userId &&
    getAssistantAccountGeneration() === epoch &&
    useAssistantStore.getState().activeConversationId === message.conversationId
  )
}

// 确认工具记录不重新执行工具。只有当前会话可以接收数据库合并后的消息。
export async function saveMessageUpdate(
  pending: PendingMessageUpdate,
  epoch: number,
) {
  if (pending.conflict) return false
  if (
    useUserStore.getState().currentUser?.id !== pending.userId ||
    getAssistantAccountGeneration() !== epoch
  )
    throw new Error('账户已切换，请回到原会话核对保存结果')

  const saved = await updateMessage(pending)

  if (saved && isCurrent(pending, epoch))
    useAssistantStore.getState().replaceMessage(saved.id, saved)

  return Boolean(saved)
}

export async function persistAssistantMessageUpdate(
  message: AiMessage,
  basis: NonNullable<PendingMessageUpdate['basis']>,
  accountGeneration = getAssistantAccountGeneration(),
): Promise<boolean> {
  if (message.id.startsWith('local-') || message.id === 'streaming') return true

  const pending: PendingMessageUpdate = { ...message, basis }

  try {
    if (await saveMessageUpdate(pending, accountGeneration)) return true

    pending.conflict = true
  } catch {
    // 回执未知，继续时复用本次修改和原值。
  }

  updateConversationDraft(
    useAssistantStore,
    message.userId,
    message.conversationId,
    (draft) => ({
      pendingMessageUpdates: [
        ...draft.pendingMessageUpdates.filter((item) => item.id !== message.id),
        pending,
      ],
    }),
    accountGeneration,
  )

  if (isCurrent(message, accountGeneration))
    toast.error(
      pending.conflict
        ? '这条消息已变化，请核对云端记录'
        : '修改结果已保留，继续时会先核对保存结果',
    )

  return false
}

// 待保存的回答已失去原提问时，沿用现有的冲突核对入口，不再自动补写回答。
export function keepUnsavedReply(
  pending: AiMessage,
  error: unknown,
  epoch: number,
) {
  const changed = error instanceof MessageBranchConflict

  updateConversationDraft(
    useAssistantStore,
    pending.userId,
    pending.conversationId,
    (draft) =>
      changed
        ? {
            pendingAssistantWrite: null,
            pendingMessageUpdates: [
              ...draft.pendingMessageUpdates.filter(
                (message) => message.id !== pending.id,
              ),
              { ...pending, conflict: true },
            ],
          }
        : { pendingAssistantWrite: pending },
    epoch,
  )

  if (isCurrent(pending, epoch))
    toast.error(
      changed
        ? '原对话已变化，回复未追加。请复制需要保留的内容后核对云端记录。'
        : '回复保存结果待核对，队列已暂停。继续时会先保存已有进展。',
    )
}

export async function acceptCloudMessage(pending: PendingMessageUpdate) {
  const epoch = getAssistantAccountGeneration()

  const active = () =>
    isCurrent(pending, epoch) &&
    useAssistantStore.getState().pendingMessageUpdates[0] === pending

  if (!pending.conflict || !active()) return

  if (pending.replyTo && !pending.basis) {
    const page = await listMessages(pending.conversationId)

    if (!active()) return

    const state = useAssistantStore.getState()

    useAssistantStore.setState({
      messages: page.messages,
      oldestMessageCursor: page.messages[0] ?? null,
      hasMoreMessages: page.hasMore,
      targetMessageId: null,
      pendingMessageUpdates: state.pendingMessageUpdates.slice(1),
    })

    invalidateCanvasSnapshot()

    return
  }

  const saved = await getHistoricalMessage(
    pending.userId,
    pending.conversationId,
    pending.id,
  )

  if (!active()) return

  const state = useAssistantStore.getState()

  if (saved) state.replaceMessage(pending.id, saved)
  else state.removeMessage(pending.id)

  useAssistantStore.setState({
    pendingMessageUpdates: state.pendingMessageUpdates.slice(1),
  })

  invalidateCanvasSnapshot()
}
