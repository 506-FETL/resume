import type { ConversationRemovalIntent } from '../contracts/history'
import type { AiConversation } from '../contracts/types'

interface ConversationRemoval {
  readOwner(): Promise<{ id: string } | null>
  inspect(id: string): Promise<ConversationRemovalIntent | null>
  removeWithSources(intent: ConversationRemovalIntent): Promise<void>
  invalidate(ownerId: string, id: string): void
}

export function bindConversationRemoval(ports: ConversationRemoval) {
  async function inspectConversationRemoval({
    id,
    userId,
  }: Pick<AiConversation, 'id' | 'userId'>) {
    const intent = await ports.inspect(id)
    const owner = await ports.readOwner()

    if (owner?.id !== userId || (intent && intent.userId !== userId))
      throw new Error('登录状态已改变，请重新确认。')

    return intent
  }

  async function deleteConversation(intent: ConversationRemovalIntent) {
    const owner = await ports.readOwner()

    if (owner?.id !== intent.userId)
      throw new Error('登录状态已改变，请重新确认。')

    try {
      await ports.removeWithSources(intent)
    } catch (error) {
      // 只有本人重新核实会话确实不存在，才能确认已完成。不可重放无条件删除。
      const current = await inspectConversationRemoval(intent)

      if (current?.removing)
        throw new Error('会话仍在清理，重新选择删除可继续。', { cause: error })
      if (current) throw error
    } finally {
      ports.invalidate(owner.id, intent.id)
    }
  }

  async function discardEmptyConversation(created: AiConversation) {
    const intent = await inspectConversationRemoval(created)

    if (
      !intent ||
      intent.messageCount ||
      intent.attachmentCount ||
      intent.removing ||
      created.metadataRevision !== 0 ||
      intent.metadataRevision !== created.metadataRevision ||
      intent.cloudResumeId !== null ||
      created.resumeId !== null ||
      intent.title !== created.title ||
      intent.updatedAt !== created.updatedAt
    )
      return

    await deleteConversation(intent)
  }

  return {
    deleteConversation,
    inspectConversationRemoval,
    discardEmptyConversation,
  }
}
