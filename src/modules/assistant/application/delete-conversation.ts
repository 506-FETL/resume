interface ConversationRemoval {
  readOwner(): Promise<{ id: string } | null>
  removeWithSources(id: string): Promise<unknown>
  invalidate(ownerId: string, id: string): void
}

export function bindConversationRemoval(ports: ConversationRemoval) {
  return async function deleteConversation(id: string) {
    const owner = await ports.readOwner()

    if (!owner) throw new Error('用户未登录')

    await ports.removeWithSources(id)
    ports.invalidate(owner.id, id)
  }
}
