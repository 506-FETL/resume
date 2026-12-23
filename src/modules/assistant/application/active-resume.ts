import type { AiConversation } from '../contracts/types'

interface ConversationPorts {
  activeId: () => string | null
  find: (id: string) => AiConversation | undefined
  isOffline: (resumeId: string) => boolean
  bind: (
    id: string,
    expected: string | null,
    resumeId: string,
  ) => Promise<AiConversation>
  persistBinding: (conversation: AiConversation) => void
}

export function createActiveResume({
  activeId,
  find,
  persistBinding,
  isOffline,
  bind,
}: ConversationPorts) {
  async function setConversationResume(
    conversationId: string,
    resumeId: string,
    expected: string | null,
    isCurrent: () => boolean,
  ) {
    const conversation = find(conversationId)

    if (
      !conversation ||
      !isCurrent() ||
      (conversation.resumeId !== expected && conversation.resumeId !== resumeId)
    )
      throw new Error('会话已切换，请重新选择简历。')

    if (isOffline(resumeId)) {
      persistBinding({ ...conversation, resumeId })

      return
    }

    const saved = await bind(
      conversationId,
      conversation.cloudResumeId,
      resumeId,
    )

    const current = find(conversationId)

    if (
      !isCurrent() ||
      !current ||
      saved.resumeId !== resumeId ||
      (current.resumeId !== expected && current.resumeId !== resumeId) ||
      (current.metadataRevision > saved.metadataRevision &&
        current.cloudResumeId !== resumeId)
    )
      throw new Error('会话绑定已变化，请刷新后重新确认。')

    persistBinding(
      current.metadataRevision > saved.metadataRevision
        ? { ...current, resumeId }
        : saved,
    )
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
