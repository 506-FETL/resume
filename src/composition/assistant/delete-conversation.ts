import { readSessionOwner } from '@/lib/transport/supabase/session'
import { bindConversationRemoval } from '@/modules/assistant/application/delete-conversation'
import { invalidateConversationSummary } from '@/modules/assistant/application/conversation-history'
import { inspectRemoval } from '@/modules/assistant/adapters/supabase/conversations'

export const {
  deleteConversation,
  inspectConversationRemoval,
  discardEmptyConversation,
} = bindConversationRemoval({
  readOwner: readSessionOwner,
  inspect: inspectRemoval,
  async removeWithSources({ id, userId, stamp }) {
    const { deleteConversationExperienceSources } =
      await import('@/composition/experience/changes')

    await deleteConversationExperienceSources(id, userId, stamp)
  },
  invalidate: invalidateConversationSummary,
})
