import { backgroundFailure } from '@/lib/diagnostics'
import { useInfiniteQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  collectConversations,
  collectMessages,
  getConversations,
  upsertConversation,
} from '@/modules/assistant/application/conversation-history'
import {
  conversationListQuery,
  conversationMessagesQuery,
  loadConversationSummary,
  readLatestMessages,
} from '@/modules/assistant/application/conversations-service'
import { accountIdentity } from '@/modules/identity/store/account'
import useAssistantStore, {
  readLastConversationId,
} from '@/modules/assistant/store'

function preloadAssistantText() {
  import('../../components/message-bubble/text-part')
    .then(({ TextPart }) => TextPart.preload())
    .catch(backgroundFailure.request)
}

// 首屏预取和导航按需发起首读。翻页、重试和写入始终使用同一份查询数据。
export function useConversationList() {
  const owner = accountIdentity.getState().userId ?? ''

  return useInfiniteQuery(
    {
      ...conversationListQuery(owner),
      enabled: false,
      select: collectConversations,
    },
    client,
  )
}

export function useConversationMessages() {
  const owner = accountIdentity.getState().userId ?? ''
  const id = useAssistantStore((s) => s.activeConversationId)

  return useInfiniteQuery(
    {
      ...conversationMessagesQuery(owner, id, preloadAssistantText),
      enabled: false,
      select: collectMessages,
    },
    client,
  )
}

export async function loadAssistantMessages(
  owner: string,
  id: string,
  restore = false,
) {
  const known = getConversations().find((row) => row.id === id)

  const page = await readLatestMessages(
    owner,
    id,
    restore || !known,
    preloadAssistantText,
  )

  const conversation =
    page.conversation === undefined
      ? (known ?? (await loadConversationSummary(owner, id)))
      : page.conversation

  if (!conversation) return null
  if (!known || restore) upsertConversation(conversation)

  return page
}

export function preloadAssistantHistory() {
  const owner = accountIdentity.getState().userId

  if (!owner) return

  const target =
    useAssistantStore.getState().activeConversationId ??
    readLastConversationId()

  client.prefetchInfiniteQuery(conversationListQuery(owner))

  if (target)
    client.prefetchInfiniteQuery(
      conversationMessagesQuery(owner, target, preloadAssistantText, true),
    )
}
