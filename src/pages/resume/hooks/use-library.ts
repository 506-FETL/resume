import { useEffect, useMemo } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import useResumeListStore from '@/modules/resume/library/store'
import {
  libraryQuery as pagesQuery,
  libraryCountsQuery,
  invalidateLibrary,
} from '@/modules/resume/library/store/library/queries'
import { getFilterTotal } from '@/modules/resume/library/store/listing/queries'
import { subscribeToLibrary } from '@/modules/resume/library/store/library/subscription'
import { normalizeResumeLibraryQuery } from '@/modules/resume/library/domain/search'
import { preloadCards } from '../store/cards'

export function useLibrary() {
  const owner = useUserStore((s) => s.currentUser?.id ?? null)
  const ready = useUserStore((s) => s.authStatus !== 'unknown')
  const filterMode = useResumeListStore((s) => s.filterMode)
  const libraryQuery = useResumeListStore((s) => s.libraryQuery)
  const input = useResumeListStore((s) => s.librarySearchInput)
  const requested = useResumeListStore((s) => s.libraryPage)
  const pending = normalizeResumeLibraryQuery(input) !== libraryQuery

  const query = useInfiniteQuery(
    { ...pagesQuery(owner, filterMode, libraryQuery), enabled: ready },
    client,
  )

  const all = useQuery({ ...libraryCountsQuery(owner), enabled: ready }, client)

  const search = useQuery(
    {
      ...libraryCountsQuery(owner, libraryQuery),
      enabled: ready && !!libraryQuery,
    },
    client,
  )

  const counts = libraryQuery ? search : all
  const count = counts.data ? getFilterTotal(counts.data, filterMode) : null
  const pages = query.data?.pages
  const last = pages?.length ?? 0
  const available = pages?.at(-1)?.items.length ? last : Math.max(last - 1, 1)

  const total =
    pages && !query.hasNextPage
      ? pages.reduce((n, p) => n + p.items.length, 0)
      : count

  const page = Math.min(requested, available)
  const items = pages?.[page - 1]?.items
  const hasNextPage = page < available || query.hasNextPage

  useEffect(() => {
    if (!owner) return

    return subscribeToLibrary(owner)
  }, [owner])

  useEffect(() => {
    if (items?.length) preloadCards()
  }, [items])

  useEffect(() => {
    if (pages && !query.isFetching && !query.isError && requested !== page)
      useResumeListStore.setState({ libraryPage: page })
  }, [pages, page, requested, query.isFetching, query.isError])

  function loadLibraryPage(next: number) {
    if (next > available && query.hasNextPage) {
      query.fetchNextPage({ cancelRefetch: false }).then((result) => {
        // 末页被删空时，上一页的行和总数也可能已经变化。
        if (result.isSuccess && !result.data.pages.at(-1)?.items.length)
          invalidateLibrary()
      })
    } else if (next === page && query.isError) query.refetch()

    useResumeListStore.setState({ libraryPage: next })
  }

  const completeIds = useMemo(() => {
    if (
      !pages ||
      filterMode !== 'all' ||
      libraryQuery ||
      query.isError ||
      query.isFetching
    )
      return

    const ids = new Set(
      pages.flatMap((p) => p.items.map((item) => item.resume_id)),
    )

    if (ids.size === total) return ids
  }, [pages, filterMode, libraryQuery, query.isError, query.isFetching, total])

  return {
    ready,
    filterMode,
    libraryQuery,
    items,
    completeIds,
    loading: !ready || pending || query.isFetching,
    initialLoading: !ready || query.isLoading,
    emptyLibrary:
      !!items &&
      !items.length &&
      !query.isError &&
      !input &&
      !libraryQuery &&
      filterMode === 'all' &&
      (all.isError || all.data?.all === 0),
    error: pending ? null : query.error,
    libraryCounts: all.data,
    counts: counts.data ?? null,
    page,
    total,
    hasNextPage,
    loadLibraryPage,
    requested,
    all,
    search,
  }
}
