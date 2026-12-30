import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import {
  focusManager,
  infiniteQueryOptions,
  queryOptions,
  type InfiniteData,
} from '@tanstack/react-query'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import {
  readSearchIndex,
  getOfflineResumeLibraryGroups,
  getOfflineResumeLibraryIndex,
  getOrderedOfflineResumeIds,
} from '@/modules/resume/adapters/indexeddb/library-index'
import {
  getOfflineResumeSummaries,
  getOfflineResumeSummariesByIds,
} from '@/modules/resume/adapters/indexeddb/summaries'
import {
  getResumeLibraryCounts,
  getResumeLibraryPage,
} from '@/modules/resume/adapters/supabase/catalog/library'
import { RESUME_LIBRARY_PAGE_SIZE as size } from '@/modules/resume/contracts/catalog'
import type { ResumeItem } from '../items/item'
import type { ResumeFilterMode } from '../selection/resume-ui'
import { compareResumes } from '../listing/queries'

const root = 'resume-library'

export const offlineOptionsQuery = queryOptions({
  queryKey: [root, 'offline'],
  networkMode: 'always',
  queryFn: () => getOfflineResumeSummaries(),
})

type Pages = InfiniteData<{ items: ResumeItem[] }>

// 已经从本地移除的稿件即使在刷新失败时也不能重新出现。
export function removeLibraryRows(ids: ReadonlySet<string>) {
  client.setQueriesData<Pages>(
    { queryKey: [root, 'pages'] },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          items: page.items.filter((item) => !ids.has(item.resume_id)),
        })),
      },
  )

  client.setQueryData(offlineOptionsQuery.queryKey, (rows) =>
    rows?.filter((item) => !ids.has(item.resume_id)),
  )

  for (const id of ids)
    client.setQueriesData(
      {
        queryKey: [root, 'parent'],
        predicate: (q) => q.queryKey.at(-1) === id,
      },
      null,
    )
}

function localGroups() {
  return client.fetchQuery({
    queryKey: [root, 'groups'],
    queryFn: getOfflineResumeLibraryGroups,
    networkMode: 'always',
  })
}

function localIndex(search: string) {
  return client.fetchQuery({
    queryKey: [root, 'index', search],
    networkMode: 'always',
    queryFn: () =>
      getOfflineResumeLibraryIndex(
        search,
        localGroups(),
        search
          ? client.fetchQuery({
              queryKey: [root, 'fields'],
              queryFn: () => readSearchIndex(),
              networkMode: 'always',
            })
          : undefined,
      ),
  })
}

async function localCounts(search: string) {
  if (!search) return (await localGroups()).counts

  const found = await localIndex(search)

  return {
    all: found.all.length,
    roots: found.roots.length,
    variants: found.variantCount,
    readyVariants: found.variants.length,
    pending: found.pending.length,
  }
}

export function libraryCountsQuery(owner: string | null, search = '') {
  return queryOptions({
    queryKey: [root, 'counts', owner, search],
    networkMode: 'always',
    queryFn: async (): Promise<ResumeLibraryCounts> => {
      const [local, cloud] = await Promise.all([
        localCounts(search),
        owner
          ? getResumeLibraryCounts(owner, search)
          : { all: 0, roots: 0, variants: 0, readyVariants: 0, pending: 0 },
      ])

      return {
        all: cloud.all + local.all,
        roots: cloud.roots + local.roots,
        readyVariants: cloud.readyVariants + local.readyVariants,
        cloud: cloud.roots,
        local: local.roots,
        offline: local.all,
        pending: cloud.pending + local.pending,
      }
    },
  })
}

export interface ResumeLibraryCounts {
  all: number
  cloud: number
  local: number
  roots: number
  readyVariants: number
  offline: number
  pending: number
}

// 两个来源各取至多一页。未显示的摘要交给下一页，只补齐缺少的条数。
type Position = {
  cloud: number | null
  local: number | null
  rest: ResumeItem[]
}

async function readLocal(
  search: string,
  filter: ResumeFilterMode,
  offset: number,
  limit: number,
) {
  const ids =
    !search && filter === 'all'
      ? await getOrderedOfflineResumeIds(limit, offset)
      : (await localIndex(search))[filter].slice(offset, offset + limit)

  return ids.length ? getOfflineResumeSummariesByIds(ids) : []
}

export function libraryQuery(
  owner: string | null,
  filter: ResumeFilterMode = 'all',
  search = '',
) {
  return infiniteQueryOptions({
    queryKey: [root, 'pages', owner, filter, search],
    networkMode: 'always',
    initialPageParam: {
      cloud: owner ? 0 : null,
      local: 0,
      rest: [],
    } as Position,
    queryFn: async ({ pageParam: { cloud, local, rest } }) => {
      const kept = rest.filter((item) => item.isOffline).length
      const remoteSize = size - (rest.length - kept)
      const localSize = size - kept

      const [remote, offline] = await Promise.all([
        owner && cloud !== null && remoteSize > 0
          ? getResumeLibraryPage(owner, filter, cloud, remoteSize, search)
          : [],
        local !== null && localSize > 0
          ? readLocal(search, filter, local, localSize)
          : [],
      ])

      const merged = [...rest, ...remote, ...offline].sort(compareResumes)

      const next: Position = {
        cloud:
          cloud === null || remote.length < remoteSize
            ? null
            : cloud + remote.length,
        local:
          local === null || offline.length < localSize
            ? null
            : local + offline.length,
        rest: merged.slice(size),
      }

      return { items: merged.slice(0, size), next }
    },
    getNextPageParam: ({ next }) =>
      next.cloud === null && next.local === null && !next.rest.length
        ? undefined
        : next,
  })
}

export function cachedResume(owner: string | null, id: string) {
  const data = client.getQueriesData<Pages>({
    queryKey: [root, 'pages', owner],
    stale: false,
  })

  for (const [, result] of data) {
    for (const page of result?.pages ?? []) {
      const item = page.items.find((r) => r.resume_id === id)

      if (item) return item
    }
  }
}

export function invalidateLibrary(mode?: 'on-next-visit') {
  const queryKey = [root]

  return mode
    ? client.invalidateQueries({ queryKey, refetchType: 'none' })
    : refreshQueries({ queryKey })
}

// 本地稿也可能在另一标签中增删。回到前台时一并失效索引、列表和计数。
focusManager.subscribe((focused) => {
  if (focused) invalidateLibrary()
})

subscribeResumeReadChanges(() => invalidateLibrary('on-next-visit'))
