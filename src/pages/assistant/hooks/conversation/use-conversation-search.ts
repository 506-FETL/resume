import type { ConversationSearchStatus } from '../../types'
import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { uniqBy } from 'es-toolkit/array'
import { useDebouncedValue } from '@/hooks/timing/use-debounce'
import useUserStore from '@/modules/identity/store'
import { searchConversations } from '@/modules/assistant/application/conversations-service'
import {
  CONVERSATION_SEARCH_DEBOUNCE_MS,
  CONVERSATION_SEARCH_MIN_LENGTH,
  CONVERSATION_SEARCH_PAGE_SIZE as pageSize,
} from '../../const'

export function useConversationSearch(open: boolean) {
  const [query, setQuery] = useState('')
  const owner = useUserStore((state) => state.currentUser?.id)
  const normalized = query.trim()

  const debounced = useDebouncedValue(
    normalized,
    CONVERSATION_SEARCH_DEBOUNCE_MS,
  )

  const searchable = normalized.length >= CONVERSATION_SEARCH_MIN_LENGTH
  const term = searchable && normalized === debounced ? normalized : ''

  const search = useInfiniteQuery({
    queryKey: ['assistant-search', owner, term],
    enabled: open && !!owner && !!term,
    gcTime: 0,
    staleTime: 0,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const rows = await searchConversations({
        query: term,
        limit: pageSize + 1,
        offset: pageParam,
        signal,
      })

      return {
        items: rows.slice(0, pageSize),
        next: rows.length > pageSize ? pageParam + pageSize : undefined,
      }
    },
    getNextPageParam: (page) => page.next,
    select: (data) =>
      uniqBy(
        data.pages.flatMap((page) => page.items),
        (item) => `${item.conversationId}:${item.messageId ?? 'title'}`,
      ),
  })

  const results = search.data ?? []

  const status: ConversationSearchStatus = !searchable
    ? 'idle'
    : search.isPending
      ? 'loading'
      : search.isError
        ? 'error'
        : results.length
          ? 'ready'
          : 'empty'

  return {
    query,
    setQuery,
    results,
    status,
    hasMore: search.hasNextPage,
    loadingMore: search.isFetchingNextPage,
    loadMore: () => search.fetchNextPage({ cancelRefetch: false }),
    retry: () =>
      search.isFetchNextPageError ? search.fetchNextPage() : search.refetch(),
  }
}
