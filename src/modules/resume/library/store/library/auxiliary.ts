import { getOfflineResumeSummariesByIds } from '@/modules/resume/adapters/indexeddb/summaries'
import {
  getResumeLibraryOptionsPage,
  getResumeLibraryPage,
} from '@/modules/resume/adapters/supabase/catalog/library'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/modules/resume/contracts/catalog'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import { accountIdentity } from '@/modules/identity/store/account'
import { getErrorMessage } from '@/utils/error'
import type { ResumeItem } from '../items/item'
import { compareResumes } from '../listing/queries'
import { readCompleteLibraryItems, type LibraryQueryCache } from './cache-model'
import { getQueryCache, readLocalIndex } from './load-cache'
import { rememberLibraryItems } from './parents'
import type {
  LibraryGet,
  LibraryRuntime,
  LibrarySet,
  ResumeLibrarySlice,
} from './types'

async function readAuxiliaryItems(
  cache: LibraryQueryCache,
  ownerId: string | null,
  filter: 'all' | 'pending',
  current: () => boolean,
  onTasks: (items: ResumeItem[], offline: boolean) => void,
) {
  const reads = [readCloudItems(), readLocalItems(cache, filter, current)]

  // 一个来源断线时，先到的任务仍可重试或丢弃。候选选择器须等两侧齐备。
  const settled = await Promise.allSettled(
    reads.map(async (read, index) => {
      const rows = await read

      if (filter === 'pending' && current()) onTasks(rows, index === 1)

      return rows
    }),
  )

  return settled
    .flatMap((result) => {
      if (result.status === 'rejected') throw result.reason

      return result.value
    })
    .sort(compareResumes)

  async function readCloudItems() {
    const items: ResumeItem[] = []

    // 数量尚未就绪时，以不足一批的返回确认该来源已读完。
    while (
      ownerId &&
      current() &&
      items.length < (cache.index?.cloud[filter] ?? Infinity)
    ) {
      const batch =
        filter === 'all'
          ? await getResumeLibraryOptionsPage(ownerId, items.length)
          : await getResumeLibraryPage(ownerId, filter, items.length)

      items.push(...batch)

      if (batch.length < RESUME_LIBRARY_PAGE_SIZE) break
    }

    return items
  }
}

async function readLocalItems(
  cache: LibraryQueryCache,
  filter: 'all' | 'pending',
  current: () => boolean,
) {
  const local = await readLocalIndex(cache)
  const ids = local[filter]
  const items: ResumeItem[] = []

  for (
    let offset = 0;
    offset < ids.length && current();
    offset += RESUME_LIBRARY_PAGE_SIZE
  ) {
    const batch = await getOfflineResumeSummariesByIds(
      ids.slice(offset, offset + RESUME_LIBRARY_PAGE_SIZE),
    )

    items.push(...batch)
  }

  return items
}

export function createAuxiliaryActions(
  runtime: LibraryRuntime,
  set: LibrarySet,
  get: LibraryGet,
): Pick<
  ResumeLibrarySlice,
  'loadLibraryOptions' | 'loadLibraryPendingItems' | 'loadLibraryOfflineOptions'
> {
  async function load(kind: 'options' | 'pending' | 'offline', force = false) {
    const revision = runtime.revision
    let queryKey: readonly unknown[] | undefined
    const current = () => runtime.revision === revision

    const status = (loading: boolean, error: string | null = null) => {
      if (kind === 'options')
        set({ libraryOptionsLoading: loading, libraryOptionsError: error })
      else if (kind === 'pending')
        set({ libraryPendingLoading: loading, libraryPendingError: error })
      else set({ libraryOfflineLoading: loading, libraryOfflineError: error })
    }

    status(true)

    try {
      const { workspaceQueryClient: client } =
        await import('@/lib/data/query-client')

      if (!current()) return

      runtime.client = client

      const { authStatus, userId } = accountIdentity.getState()

      const ownerId =
        kind !== 'offline' && authStatus === 'unknown'
          ? ((await getCurrentUser())?.id ?? null)
          : userId

      if (!current()) return

      queryKey = ['resume-library', ownerId, revision, kind]

      if (force) client.removeQueries({ queryKey })

      const items = await client.fetchQuery({
        queryKey,
        staleTime: Infinity,
        queryFn: ({ signal }) => {
          const active = () => current() && !signal.aborted
          const cache = getQueryCache(runtime, '')
          const complete = readCompleteLibraryItems(cache)

          if (kind === 'offline')
            return (
              complete?.filter((item) => item.isOffline) ??
              readLocalItems(cache, 'all', active)
            )
          if (complete)
            return kind === 'options'
              ? complete
              : complete.filter(
                  (item) =>
                    item.derived_status === 'generating' ||
                    item.derived_status === 'failed',
                )

          return readAuxiliaryItems(
            cache,
            ownerId,
            kind === 'options' ? 'all' : 'pending',
            active,
            (rows, offline) => {
              rememberLibraryItems(set, get, rows)

              set((state) => ({
                libraryPendingItems: [
                  ...state.libraryPendingItems.filter(
                    (row) => Boolean(row.isOffline) !== offline,
                  ),
                  ...rows,
                ].sort(compareResumes),
              }))
            },
          )
        },
      })

      if (!current() || client.getQueryData(queryKey) !== items) return

      if (kind === 'options') set({ libraryOptions: items })
      else if (kind === 'offline') set({ offlineResumes: items })
      else {
        rememberLibraryItems(set, get, items)
        set({ libraryPendingItems: items })
      }

      status(false)
    } catch (error) {
      if (
        current() &&
        (!queryKey || runtime.client?.getQueryState(queryKey)?.error === error)
      )
        status(false, getErrorMessage(error))
    }
  }

  return {
    loadLibraryOptions: (force) => load('options', force),
    loadLibraryPendingItems: (force) => load('pending', force),
    loadLibraryOfflineOptions: (force) => load('offline', force),
  }
}
