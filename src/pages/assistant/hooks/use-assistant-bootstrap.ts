import { useEffect } from 'react'
import { accountIdentity } from '@/modules/identity/store/account'
import {
  getConversations,
  removeConversationLocal,
  upsertConversation,
} from '@/modules/assistant/application/conversation-history'
import { loadAssistantConversations } from '@/modules/assistant/application/conversations-service'
import useAssistantStore, {
  cancelActiveAssistantRun,
  clearLastConversationId,
  readLastConversationId,
  writeLastConversationId,
} from '@/modules/assistant/store'
import { getErrorMessage } from '@/utils/error'
import { loadAssistantMessages } from './conversation/conversation-reads'

export async function loadAssistantHistory() {
  const owner = accountIdentity.getState().userId

  if (!owner) return

  const initial = useAssistantStore.getState()
  const retry = initial.bootstrapError

  let target =
    retry?.conversationId ??
    initial.activeConversationId ??
    readLastConversationId()

  const list = retry?.conversationId
    ? undefined
    : loadAssistantConversations(owner)

  // 恢复已知会话不等侧栏；侧栏错误由列表独立展示和重试。
  list?.catch(() => {})

  if (!retry && !target && initial.pendingConversationId === null) return

  const ownsView = () =>
    useAssistantStore.getState().pendingConversationId === (target ?? undefined)

  useAssistantStore.setState({
    bootstrapError: null,
    pendingConversationId: target ?? undefined,
  })

  try {
    if (target) {
      const page = await loadAssistantMessages(owner, target, true)

      if (!ownsView()) return
      if (page) {
        if (page.conversation && list) {
          const current = page.conversation

          list.then(
            () => {
              if (
                useAssistantStore.getState().activeConversationId ===
                  current.id &&
                !getConversations().some((item) => item.id === current.id)
              )
                upsertConversation(current)
            },
            () => {},
          )
        }

        initial.setConversationView(target)
        writeLastConversationId(target)

        return
      }

      clearLastConversationId(target)
      removeConversationLocal(target)
      target = null
      useAssistantStore.setState({ pendingConversationId: undefined })
    }

    const first = await (list ?? loadAssistantConversations(owner))

    if (!ownsView()) return

    target = first.conversations[0]?.id ?? null

    if (target) {
      useAssistantStore.setState({ pendingConversationId: target })
      await loadAssistantMessages(owner, target)

      if (!ownsView()) return

      writeLastConversationId(target)
    }

    initial.setConversationView(target)
  } catch (error) {
    if (ownsView())
      useAssistantStore.setState({
        pendingConversationId: null,
        bootstrapError: {
          conversationId: target,
          message: getErrorMessage(error),
          preserveView:
            !!initial.activeConversationId &&
            initial.activeConversationId === target,
        },
      })
  }
}

export function useAssistantBootstrap() {
  useEffect(() => {
    loadAssistantHistory()

    return cancelActiveAssistantRun
  }, [])
}
