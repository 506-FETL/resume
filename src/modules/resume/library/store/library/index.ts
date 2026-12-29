import { isOfflineResumeStoreEmpty } from '@/modules/resume/adapters/indexeddb/offline-storage'
import { normalizeResumeLibraryQuery } from '@/modules/resume/library/domain/search'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import { accountIdentity } from '@/modules/identity/store/account'
import { getErrorMessage } from '@/utils/error'
import {
  getFilterTotal,
  getLibraryPageNumber,
  resumeVersion,
} from '../listing/queries'
import { readCachedLibraryItems, readCompleteLibraryItems } from './cache-model'
import { createAuxiliaryActions } from './auxiliary'
import {
  clearCache,
  createLibraryRuntime,
  getQueryCache,
  invalidateQueryCache,
  readIndex,
} from './load-cache'
import { readQueryPage } from '../listing/library-page'
import {
  loadLibraryParents,
  rememberLibraryItems,
  recheckPageParents,
  retainVisibleParents,
} from './parents'
import type { LibraryGet, LibrarySet, ResumeLibrarySlice } from './types'

export function createResumeLibrarySlice(
  set: LibrarySet,
  get: LibraryGet,
): ResumeLibrarySlice {
  let lastUpdate: { id: string; version: string; request: number } | undefined
  let pendingPage: number | undefined
  let parentsInvalidated = false

  const runtime = createLibraryRuntime()

  function prepareParents(
    items: ResumeLibrarySlice['libraryItems'],
    correctedPage = false,
  ) {
    // 刷新失败时旧列表仍可操作，成功切换后再丢弃旧来源。
    if (parentsInvalidated) {
      set({ libraryParents: {}, libraryParentErrors: {} })
      parentsInvalidated = false
    }
    if (correctedPage) recheckPageParents(runtime, set, get, items)

    rememberLibraryItems(set, get, items)

    const ids = items.flatMap((item) =>
      item.parent_resume_id ? [item.parent_resume_id] : [],
    )

    if (ids.length) get().loadLibraryParents(ids)
  }

  // 页码、失败请求与可选项只属于同一账户代次的同一组查询条件。
  function firstPage() {
    return {
      libraryItems: [],
      libraryPage: 1,
      libraryHasNextPage: false,
      libraryLoading: true,
      libraryError: null,
      libraryFailedPage: null,
      libraryTotal: null,
      librarySearchCounts: null,
      librarySearchCountError: null,
    }
  }

  function invalidateData() {
    clearCache(runtime)
    parentsInvalidated = true

    set((state) => ({
      libraryTotal: null,
      librarySearchCountError: null,
      librarySearchCounts: null,
      libraryCountsError: null,
      ...retainVisibleParents(state),
      libraryAuxiliaryRevision: state.libraryAuxiliaryRevision + 1,
      libraryOptionsLoading: false,
      libraryPendingLoading: false,
      libraryOfflineLoading: false,
    }))
  }

  function invalidatePageQuery(query: string) {
    invalidateQueryCache(runtime, query)

    set({
      libraryTotal: null,
      libraryHasNextPage: false,
      ...(query ? { librarySearchCounts: null } : { libraryCounts: null }),
    })
  }

  return {
    libraryActive: false,
    libraryGeneration: 0,
    libraryAccountId: null,
    ...firstPage(),
    getCompleteLibraryIndex: (visible) => {
      const state = get()
      const base = runtime.queries.get('')

      if (
        state.libraryQuery ||
        state.filterMode !== 'all' ||
        !base?.index ||
        base.index.counts !== state.libraryCounts ||
        base.index.counts.all < visible.length ||
        base.index.counts.all !== state.libraryTotal
      )
        return

      const items = readCompleteLibraryItems(base)

      if (!items) return

      // 翻页间排序变化会让同一稿件跨页出现，总行数相等仍可能漏稿。
      const byId = new Map(items.map((item) => [item.resume_id, item]))

      if (
        byId.size === items.length &&
        visible.every((item) => byId.has(item.resume_id))
      )
        return byId
    },
    libraryParents: {},
    libraryParentErrors: {},
    libraryHasLoaded: false,
    libraryCountsLoading: true,
    libraryCountsError: null,
    libraryAuxiliaryRevision: 0,
    libraryCounts: null,
    librarySearchInput: '',
    libraryQuery: '',
    libraryOptions: [],
    libraryOptionsLoading: false,
    libraryOptionsError: null,
    libraryPendingItems: [],
    libraryPendingLoading: false,
    libraryPendingError: null,
    offlineResumes: [],
    libraryOfflineLoading: false,
    libraryOfflineError: null,
    loadLibraryParents: (ids) => loadLibraryParents(runtime, set, get, ids),
    loadLibraryCounts: async () => {
      const cache = getQueryCache(runtime, '')

      if (cache.index && get().libraryCounts === cache.index.counts) return

      const current = () => runtime.queries.get('') === cache

      set({ libraryCountsLoading: true, libraryCountsError: null })

      try {
        const { counts } = await readIndex(runtime, get().libraryAccountId)

        if (!current()) return

        set((state) => ({
          libraryCounts: counts,
          ...(!state.libraryQuery && {
            libraryTotal: getFilterTotal(counts, state.filterMode),
          }),
        }))
      } catch (error) {
        if (current()) set({ libraryCountsError: getErrorMessage(error) })
      } finally {
        if (current()) set({ libraryCountsLoading: false })
      }
    },
    loadLibrarySearchCount: async () => {
      const { libraryQuery: query, libraryAccountId } = get()

      if (!query) return

      const cache = getQueryCache(runtime, query)

      const current = () =>
        query === get().libraryQuery && runtime.queries.get(query) === cache

      try {
        const { counts } = await readIndex(runtime, libraryAccountId, query)

        if (!current()) return

        set({
          librarySearchCountError: null,
          librarySearchCounts: counts,
          libraryTotal: getFilterTotal(counts, get().filterMode),
        })
      } catch (error) {
        if (current()) set({ librarySearchCountError: getErrorMessage(error) })
      }
    },
    loadLibraryPage: async (requestedPage = get().libraryPage) => {
      pendingPage = requestedPage

      const request = ++runtime.requestId
      const filter = get().filterMode
      const query = get().libraryQuery
      const cache = getQueryCache(runtime, query)

      const current = () => request === runtime.requestId

      try {
        const identity = accountIdentity.getState()

        const ownerId =
          identity.authStatus === 'unknown'
            ? ((await getCurrentUser())?.id ?? null)
            : identity.userId

        if (!current()) return

        if (get().libraryAccountId !== ownerId) {
          get().resetLibraryAccount(ownerId)

          return get().loadLibraryPage(1)
        }

        const state = get()

        if (
          !ownerId &&
          !state.libraryActive &&
          state.libraryHasLoaded &&
          state.libraryCounts?.all === 0 &&
          !state.libraryCountsError &&
          !state.libraryError &&
          !state.libraryItems.length &&
          !state.librarySearchInput &&
          !query &&
          filter === 'all' &&
          requestedPage === 1
        ) {
          set({ libraryActive: true, libraryLoading: true })

          const empty = await isOfflineResumeStoreEmpty()

          if (!current()) return
          if (empty) {
            set({ libraryTotal: 0, libraryCountsLoading: false })

            return
          }
        }

        if (!get().libraryCountsError) get().loadLibraryCounts()

        if (query && !cache.index && !get().librarySearchCountError)
          get().loadLibrarySearchCount()

        const total = cache.index
          ? getFilterTotal(cache.index.counts, filter)
          : null

        const page =
          total === null
            ? Math.max(1, requestedPage)
            : getLibraryPageNumber(requestedPage, total)

        const cached = readCachedLibraryItems(cache, filter, page)
        const stream = cache.streams.get(filter)
        const cachedPages = stream?.pages.length ?? 0

        set({
          libraryActive: true,
          libraryLoading: !cached,
          libraryError: null,
          libraryFailedPage: null,
          librarySearchCounts: query ? (cache.index?.counts ?? null) : null,
          libraryTotal: total,
          ...(cached && {
            libraryItems: cached,
            libraryHasLoaded: true,
            libraryPage: page,
            libraryHasNextPage: page < cachedPages || Boolean(stream?.hasNext),
          }),
        })

        if (cached) {
          prepareParents(cached)

          return
        }

        const readPage = (target: number, source = cache) =>
          readQueryPage(runtime, ownerId, query, filter, target, source)

        let result = await readPage(page)

        if (!current() || !result) return

        const latestTotal = get().libraryTotal
        let correctedPage = false

        // 回退到旧页或统计与游标矛盾时，当前查询的页和数量一起重读，最多核对一次。
        if (
          result.page < page &&
          (result.page <= cachedPages ||
            latestTotal === null ||
            getLibraryPageNumber(page, latestTotal) > result.page)
        ) {
          invalidatePageQuery(query)

          if (query && !runtime.queries.has('')) get().loadLibraryCounts()

          await (query
            ? get().loadLibrarySearchCount()
            : get().loadLibraryCounts())

          if (!current()) return

          const verified = get().libraryTotal

          const target =
            verified === null
              ? result.page
              : getLibraryPageNumber(page, verified)

          result = await readPage(target, getQueryCache(runtime, query))

          if (!current() || !result) return

          if (verified === null) result = { ...result, hasNext: false }
          else if (result.page < target) {
            invalidatePageQuery(query)

            throw new Error('简历数量与列表不一致，请重试')
          }

          correctedPage = true
        }

        prepareParents(result.items, correctedPage)

        set({
          libraryItems: result.items,
          libraryHasLoaded: true,
          libraryPage: result.page,
          libraryHasNextPage: result.hasNext,
        })
      } catch (error) {
        if (current())
          set({
            libraryError: getErrorMessage(error),
            libraryFailedPage: requestedPage,
          })
      } finally {
        if (current()) {
          pendingPage = undefined
          set({ libraryLoading: false })
        }
      }
    },
    refreshLibrary: async () => {
      const page = pendingPage ?? get().libraryFailedPage ?? get().libraryPage

      invalidateData()

      await get().loadLibraryPage(page)
    },
    invalidateLibraryUpdate: async (id, updatedAt) => {
      const version = resumeVersion(updatedAt)

      if (
        version &&
        lastUpdate?.id === id &&
        lastUpdate.version === version &&
        lastUpdate.request === runtime.requestId &&
        !get().libraryError
      )
        return

      const refresh = get().invalidateLibrary()

      lastUpdate = version
        ? { id, version, request: runtime.requestId }
        : undefined

      await refresh
    },
    invalidateLibrary: async (refresh) => {
      if (refresh !== 'on-next-visit' && get().libraryActive)
        return get().refreshLibrary()

      invalidateData()
    },
    cancelLibraryLoad: () => {
      pendingPage = undefined
      lastUpdate = undefined
      runtime.requestId += 1
      runtime.queries.clear()

      set({
        libraryActive: false,
        libraryLoading: false,
        libraryFailedPage: null,
      })
    },
    resetLibraryAccount: (accountId) => {
      pendingPage = undefined
      lastUpdate = undefined
      parentsInvalidated = false
      clearCache(runtime)

      set((state) => ({
        offlineResumes: [],
        syncingIds: new Set(),
        isSyncing: false,
        showSyncDialog: false,
        derivePendingFor: null,
        derivedJobsOpen: false,
        _localDeletingIds: new Set(),
        removedLocalIds: new Set(),
        libraryGeneration: state.libraryGeneration + 1,
        libraryAccountId: accountId,
        ...firstPage(),
        filterMode: 'all',
        libraryParents: {},
        libraryParentErrors: {},
        libraryHasLoaded: false,
        libraryCountsLoading: true,
        libraryCountsError: null,
        libraryCounts: null,
        librarySearchInput: '',
        libraryQuery: '',
        libraryOptions: [],
        libraryOptionsLoading: false,
        libraryOptionsError: null,
        libraryPendingItems: [],
        libraryPendingLoading: false,
        libraryPendingError: null,
        libraryOfflineLoading: false,
        libraryOfflineError: null,
      }))
    },
    setLibraryFilter: (filter) => {
      if (get().filterMode === filter) return

      set({ filterMode: filter, ...firstPage() })

      get().loadLibraryPage(1)
    },
    setLibrarySearchInput: (value) => set({ librarySearchInput: value }),
    setLibraryQuery: async (value) => {
      const query = normalizeResumeLibraryQuery(value)

      if (get().libraryQuery === query) return

      set({ libraryQuery: query, ...firstPage() })

      await get().loadLibraryPage(1)
    },
    ...createAuxiliaryActions(runtime, set, get),
  }
}

export type { ResumeLibrarySlice } from './types'
