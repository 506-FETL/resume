import type {
  CatalogPage,
  CatalogQuery,
  CatalogFacets,
  ResourceOptions,
  TemplateCatalogItem,
} from '@/modules/template/contracts/source'
import type { ResourceState } from './types'
import { asTemplateError } from '@/modules/template/domain/errors'
import {
  CATALOG_PAGE_SIZE,
  CATALOG_TTL_MS,
  catalogQueryKey,
} from '@/modules/template/contracts/catalog-keys'

type CatalogIdentity = Pick<TemplateCatalogItem, 'templateId' | 'category'>

export interface CatalogState<T extends CatalogIdentity> {
  catalog: ResourceState<T[]>
  catalogQuery: CatalogQuery
  nextOffset: number | null
  refreshingCatalog: boolean
  catalogRefreshError: string | null
  loadingMore: boolean
  loadMoreError: string | null
  facets: ResourceState<CatalogFacets>
  loadCatalog: (query?: CatalogQuery, force?: boolean) => Promise<void>
  loadMore: () => Promise<void>
  loadFacets: (force?: boolean) => Promise<void>
}

interface CatalogSource<T extends CatalogIdentity> {
  listTemplatePage: (
    query?: CatalogQuery,
    options?: ResourceOptions,
  ) => Promise<CatalogPage<T>>
  getCatalogFacets: (options?: ResourceOptions) => Promise<CatalogFacets>
}

export function createCatalogActions<T extends CatalogIdentity>(
  source: CatalogSource<T>,
  set: (state: Partial<CatalogState<T>>) => void,
  get: () => CatalogState<T>,
): CatalogState<T> {
  // 缓存每个筛选已加载的页；返回筛选时保留图片、数量和分页位置。
  const snapshots = new Map<string, CatalogPage<T> & { savedAt: number }>()

  function remember(key: string, page: CatalogPage<T>, savedAt = Date.now()) {
    snapshots.delete(key)
    snapshots.set(key, { ...page, savedAt })

    if (snapshots.size > 16) {
      const oldest = snapshots.keys().next().value

      if (oldest !== undefined) snapshots.delete(oldest)
    }
  }

  function cached(key: string) {
    const page = snapshots.get(key)

    if (!page || Date.now() - page.savedAt >= CATALOG_TTL_MS) {
      snapshots.delete(key)

      return undefined
    }

    snapshots.delete(key)
    snapshots.set(key, page)

    return page
  }

  function localPage(query: CatalogQuery) {
    // 只有已拿到完整目录才能在本地筛选，不能将第一页误当成全部结果。
    const all = cached(catalogQueryKey())

    if (!all || all.nextOffset !== null) return undefined

    const matches = all.items.filter(
      (item) =>
        (!query.style || item.category.style === query.style) &&
        (!query.layout || item.category.layout === query.layout),
    )

    const offset = query.offset ?? 0
    const end = offset + CATALOG_PAGE_SIZE

    return {
      items: matches.slice(offset, end),
      nextOffset: end < matches.length ? end : null,
      savedAt: all.savedAt,
    }
  }

  let facetsSavedAt = 0
  let catalogPending: { key: string; promise: Promise<void> } | undefined
  let facetsPending: Promise<void> | undefined

  return {
    catalog: { status: 'idle' },
    catalogQuery: {},
    nextOffset: null,
    refreshingCatalog: false,
    catalogRefreshError: null,
    loadingMore: false,
    loadMoreError: null,
    facets: { status: 'idle' },
    loadCatalog(query = {}, force = false) {
      const normalized = {
        style: query.style || null,
        layout: query.layout || null,
        offset: 0,
      }

      const key = catalogQueryKey(normalized)

      if (
        !force &&
        catalogPending?.key === key &&
        catalogQueryKey(get().catalogQuery) === key
      )
        return catalogPending.promise

      if (force) snapshots.delete(key)

      const current = get()
      const sameQuery = catalogQueryKey(current.catalogQuery) === key

      const snapshot = !force && cached(key)
      const hit = snapshot || (!force && localPage(normalized))

      if (
        snapshot &&
        sameQuery &&
        current.catalog.status === 'ready' &&
        current.catalog.data === snapshot.items &&
        !current.catalogRefreshError
      )
        return Promise.resolve()

      catalogPending = undefined

      if (hit) {
        if (!snapshot) remember(key, hit, hit.savedAt)

        set({
          catalogQuery: normalized,
          catalog: { status: 'ready', data: hit.items },
          nextOffset: hit.nextOffset,
          refreshingCatalog: false,
          catalogRefreshError: null,
          loadingMore: false,
          loadMoreError: null,
        })

        return Promise.resolve()
      }

      const previous = current.catalog

      set({
        catalogQuery: normalized,
        refreshingCatalog: true,
        catalogRefreshError: null,
        loadingMore: false,
        loadMoreError: null,
        catalog: previous.status === 'ready' ? previous : { status: 'loading' },
        nextOffset: null,
      })

      const promise = source
        .listTemplatePage(normalized, { force })
        .then(
          (page) => {
            if (get().catalogQuery === normalized) {
              remember(key, page)

              set({
                catalog: { status: 'ready', data: page.items },
                nextOffset: page.nextOffset,
                refreshingCatalog: false,
              })
            }
          },
          (error: unknown) => {
            if (get().catalogQuery === normalized) {
              const failure = asTemplateError(error)

              set({
                catalog:
                  previous.status === 'ready'
                    ? previous
                    : { status: 'error', error: failure },
                catalogRefreshError:
                  previous.status === 'ready' ? failure.message : null,
                nextOffset: null,
                refreshingCatalog: false,
              })
            }
          },
        )
        .finally(() => {
          if (get().catalogQuery === normalized) catalogPending = undefined
        })

      catalogPending = { key, promise }

      return promise
    },
    async loadMore() {
      const state = get()

      if (
        state.refreshingCatalog ||
        state.catalogRefreshError ||
        state.loadingMore ||
        state.nextOffset === null ||
        state.catalog.status !== 'ready'
      )
        return

      const current = () => get().catalogQuery === state.catalogQuery
      const key = catalogQueryKey(state.catalogQuery)
      const startingPage = snapshots.get(key)

      set({ loadingMore: true, loadMoreError: null })

      try {
        const query = { ...state.catalogQuery, offset: state.nextOffset }
        const page = localPage(query) ?? (await source.listTemplatePage(query))

        // 切走时仍保留成功追加的页；主动刷新或淘汰了这份旧列表后才丢弃结果。
        if (
          !current() &&
          (!startingPage || snapshots.get(key) !== startingPage)
        )
          return

        const items = new Map(
          state.catalog.data.map((item) => [item.templateId, item]),
        )

        page.items.forEach((item) => items.set(item.templateId, item))

        const data = [...items.values()]

        remember(
          key,
          { items: data, nextOffset: page.nextOffset },
          startingPage?.savedAt,
        )

        if (catalogQueryKey(get().catalogQuery) === key)
          set({
            catalog: { status: 'ready', data },
            nextOffset: page.nextOffset,
          })
      } catch (error) {
        if (current()) set({ loadMoreError: asTemplateError(error).message })
      } finally {
        if (current()) set({ loadingMore: false })
      }
    },
    loadFacets(force = false) {
      if (
        !force &&
        get().facets.status === 'ready' &&
        Date.now() - facetsSavedAt < CATALOG_TTL_MS
      )
        return Promise.resolve()
      if (facetsPending && !force) return facetsPending

      if (get().facets.status !== 'ready')
        set({ facets: { status: 'loading' } })

      const promise = source
        .getCatalogFacets({ force })
        .then(
          (data) => {
            if (facetsPending === promise) {
              facetsSavedAt = Date.now()
              set({ facets: { status: 'ready', data } })
            }
          },
          (error: unknown) => {
            if (facetsPending === promise)
              set({
                facets: { status: 'error', error: asTemplateError(error) },
              })
          },
        )
        .finally(() => {
          if (facetsPending === promise) facetsPending = undefined
        })

      facetsPending = promise

      return promise
    },
  }
}
