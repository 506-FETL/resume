import { infiniteQueryOptions, type InfiniteData } from '@tanstack/react-query'
import { accountIdentity } from '@/modules/identity/store/account'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import type {
  ConversationCursor,
  ConversationPage,
  ListMessagesResult,
  MessagePageOptions,
  MessageCursor,
} from '../contracts/history'
import type { AiConversation } from '../contracts/types'

interface HistoryQueries {
  listConversations(
    owner: string,
    before?: ConversationCursor,
  ): Promise<ConversationPage>
  getConversation(owner: string, id: string): Promise<AiConversation | null>
  getConversationWithMessages(
    owner: string,
    id: string,
  ): Promise<ListMessagesResult>
  listMessages(
    id: string,
    options?: MessagePageOptions,
  ): Promise<ListMessagesResult>
}

const root = 'assistant-history'

const currentOwner = () => accountIdentity.getState().userId ?? ''
const listKey = (owner: string) => [root, 'list', owner] as const

const threadKey = (id: string | null, owner: string) =>
  [root, 'messages', id, owner] as const

export function bindConversationHistory(queries: HistoryQueries) {
  function conversationListQuery(owner: string) {
    return infiniteQueryOptions({
      queryKey: listKey(owner),
      initialPageParam: undefined as ConversationCursor | undefined,
      queryFn: async ({ pageParam }) => {
        const page = await queries.listConversations(owner, pageParam)

        const local = getConversations(owner).filter(
          (row) =>
            row.resumeId !== row.cloudResumeId &&
            page.conversations.some((item) => item.id === row.id),
        )

        return local.length
          ? {
              ...page,
              conversations: mergeConversations(local, page.conversations),
            }
          : page
      },
      getNextPageParam: (page) => page.next,
    })
  }

  function conversationMessagesQuery(
    owner: string,
    id: string | null,
    onAssistantText: () => void,
    restore = false,
  ) {
    return infiniteQueryOptions({
      queryKey: threadKey(id, owner),
      initialPageParam: undefined as MessageCursor | undefined,
      queryFn: async ({ pageParam }): Promise<ListMessagesResult> => {
        if (!id) return emptyThread

        const page = pageParam
          ? await queries.listMessages(id, { before: pageParam })
          : restore
            ? await queries.getConversationWithMessages(owner, id)
            : await queries.listMessages(id)

        if (
          page.messages.some(
            (message) =>
              message.role === 'assistant' &&
              message.parts.some(
                (part) => part.type === 'text' && part.text.trim(),
              ),
          )
        )
          onAssistantText()

        return page
      },
      getNextPageParam: ({ hasMore, messages }) => {
        const first = messages[0]

        if (hasMore && first)
          return { id: first.id, createdAt: first.createdAt }
      },
    })
  }

  return {
    conversationListQuery,
    conversationMessagesQuery,
    async loadAssistantConversations(owner: string) {
      const { pages } = await client.fetchInfiniteQuery(
        conversationListQuery(owner),
      )

      return pages[0]
    },
    loadConversationSummary(owner: string, id: string) {
      return client.fetchQuery({
        queryKey: [root, 'summary', owner, id],
        queryFn: () => queries.getConversation(owner, id),
      })
    },
    async readLatestMessages(
      owner: string,
      id: string,
      restore: boolean,
      onAssistantText: () => void,
    ) {
      return collectMessages(
        await client.fetchInfiniteQuery(
          conversationMessagesQuery(owner, id, onAssistantText, restore),
        ),
      )
    },
  }
}

const emptyThread: ListMessagesResult = { messages: [], hasMore: false }

export function collectMessages({ pages }: InfiniteData<ListMessagesResult>) {
  if (pages.length === 1) return pages[0]

  return {
    conversation: pages[0].conversation,
    messages: [...pages].reverse().flatMap((page) => page.messages),
    hasMore: pages[pages.length - 1].hasMore,
  }
}

export function getThread(id: string | null) {
  const data = client.getQueryData<InfiniteData<ListMessagesResult>>(
    threadKey(id, currentOwner()),
  )

  return data ? collectMessages(data) : emptyThread
}

export function saveThread(id: string | null, page: ListMessagesResult) {
  client.setQueryData(threadKey(id, currentOwner()), {
    pages: [page],
    pageParams: [undefined],
  })
}

function mergeConversations(
  current: AiConversation[],
  incoming: AiConversation[],
  binding = false,
) {
  const byId = new Map(current.map((item) => [item.id, item]))

  for (const item of incoming) {
    const previous = byId.get(item.id)

    // 继续沿用设备上的离线选择，直到明确切换或云端绑定发生改变。
    const keepLocal =
      !binding &&
      previous &&
      previous.resumeId !== previous.cloudResumeId &&
      previous.cloudResumeId === item.cloudResumeId

    byId.set(
      item.id,
      keepLocal ? { ...item, resumeId: previous.resumeId } : item,
    )
  }

  // 数据库统一返回 UTC 时间，保留毫秒以后的精度，同一时间按主键倒序。
  return [...byId.values()].sort((left, right) => {
    if (left.updatedAt !== right.updatedAt)
      return left.updatedAt > right.updatedAt ? -1 : 1

    return right.id.localeCompare(left.id)
  })
}

export function collectConversations({
  pages,
}: InfiniteData<ConversationPage>) {
  return pages.length === 1
    ? pages[0].conversations
    : mergeConversations(
        [],
        pages.flatMap((page) => page.conversations),
      )
}

export function getConversations(owner = currentOwner()) {
  const data = client.getQueryData<InfiniteData<ConversationPage>>(
    listKey(owner),
  )

  return data ? collectConversations(data) : []
}

function saveList(conversations: AiConversation[]) {
  const key = listKey(currentOwner())
  const current = client.getQueryData<InfiniteData<ConversationPage>>(key)
  const next = current?.pages.at(-1)?.next ?? null

  client.setQueryData(key, {
    pages: [{ conversations, next }],
    pageParams: [undefined],
  })
}

export function upsertConversation(
  conversation: AiConversation,
  change?: 'binding' | 'metadata',
) {
  const rows = getConversations()

  if (change && !rows.some((item) => item.id === conversation.id)) return

  saveList(mergeConversations(rows, [conversation], change === 'binding'))
}

export function removeConversationLocal(id: string) {
  saveList(getConversations().filter((item) => item.id !== id))
  client.removeQueries({ queryKey: threadKey(id, currentOwner()) })
}

export function invalidateConversationMessages(id: string) {
  refreshQueries({ queryKey: [root, 'messages', id] })
}

export function invalidateConversationSummary(ownerId: string, id: string) {
  refreshQueries({ queryKey: [root, 'list', ownerId] })
  refreshQueries({ queryKey: [root, 'summary', ownerId, id] })
  invalidateConversationMessages(id)
}
