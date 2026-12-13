import useAssistantStore from '@/store/assistant/state'

export function activeConversationId() {
  return useAssistantStore.getState().activeConversationId
}

export function setConversationResume(
  conversationId: string,
  resumeId: string,
) {
  const { conversations, upsertConversation } = useAssistantStore.getState()
  const conversation = conversations.find((item) => item.id === conversationId)

  if (conversation && conversation.resumeId !== resumeId)
    upsertConversation({ ...conversation, resumeId })
}

// 写操作、撤销和上下文只跟随会话绑定，不能回退到其他会话的编辑目标。
export function resolveActiveResumeId(): string | null {
  const { activeConversationId, conversations } = useAssistantStore.getState()

  if (!activeConversationId) return null

  return (
    conversations.find(
      (conversation) => conversation.id === activeConversationId,
    )?.resumeId ?? null
  )
}
