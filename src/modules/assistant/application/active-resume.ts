import type { AiConversation } from '../contracts/types'

interface ConversationPorts {
  activeId: () => string | null
  find: (id: string) => AiConversation | undefined
  persistBinding: (conversation: AiConversation) => void
}

export function createActiveResume({
  activeId,
  find,
  persistBinding,
}: ConversationPorts) {
  function setConversationResume(conversationId: string, resumeId: string) {
    const conversation = find(conversationId)

    if (conversation && conversation.resumeId !== resumeId)
      persistBinding({ ...conversation, resumeId })
  }

  // 会话未绑定时，禁止回退到其他会话或编辑器的修改目标。
  function resolveActiveResumeId() {
    const id = activeId()

    return id ? (find(id)?.resumeId ?? null) : null
  }

  return {
    activeConversationId: activeId,
    setConversationResume,
    resolveActiveResumeId,
  }
}
