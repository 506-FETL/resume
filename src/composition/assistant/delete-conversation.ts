import { readSessionOwner } from '@/lib/transport/supabase/session'
import { bindConversationRemoval } from '@/modules/assistant/application/delete-conversation'
import { invalidateConversationSummary } from '@/modules/assistant/application/conversation-history'

export const deleteConversation = bindConversationRemoval({
  readOwner: readSessionOwner,
  async removeWithSources(id) {
    const { deleteConversationExperienceSources } =
      await import('@/composition/experience/changes')

    await deleteConversationExperienceSources(id)
  },
  invalidate: invalidateConversationSummary,
})
