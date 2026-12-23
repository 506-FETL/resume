import type {
  AiMessage,
  PendingMessageUpdate,
} from '@/modules/assistant/contracts/types'
import { toast } from 'sonner'
import { updateMessage } from '@/composition/assistant/conversations'
import { getHistoricalMessage } from '@/composition/assistant/history'
import useUserStore from '@/store/user'
import useAssistantStore from '../store'
import {
  getDraftRecoveryEpoch,
  updateConversationDraft,
} from '@/flows/assistant/sessions'

function isCurrent(message: AiMessage, epoch: number) {
  return (
    useUserStore.getState().currentUser?.id === message.userId &&
    getDraftRecoveryEpoch(message.userId) === epoch &&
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
    getDraftRecoveryEpoch(pending.userId) !== epoch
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
  recoveryEpoch = getDraftRecoveryEpoch(message.userId),
): Promise<boolean> {
  if (message.id.startsWith('local-') || message.id === 'streaming') return true

  const pending: PendingMessageUpdate = { ...message, basis }

  try {
    if (await saveMessageUpdate(pending, recoveryEpoch)) return true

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
    recoveryEpoch,
  )

  if (isCurrent(message, recoveryEpoch))
    toast.error(
      pending.conflict
        ? '这条消息已变化，请核对云端记录'
        : '修改结果已保留，继续时会先核对保存结果',
    )

  return false
}

export async function acceptCloudMessage(pending: PendingMessageUpdate) {
  const epoch = getDraftRecoveryEpoch(pending.userId)

  const active = () =>
    isCurrent(pending, epoch) &&
    useAssistantStore.getState().pendingMessageUpdates[0] === pending

  if (!pending.conflict || !active()) return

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

  state.bumpCanvasRefresh()
}
