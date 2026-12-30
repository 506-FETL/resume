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

async function readCloudItems(
  cache: LibraryQueryCache,
  ownerId: string | null,
  filter: 'all' | 'pending',
  current: () => boolean,
) {
  const items: ResumeItem[] = []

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
  // 待处理任务按来源先到先显示，另一侧失败时仍能操作已到的任务。
  async function readPending(
    cache: LibraryQueryCache,
    ownerId: string | null,
    active: () => boolean,
  ) {
    function publish(rows: ResumeItem[], offline: boolean) {
      if (active()) {
        rememberLibraryItems(set, get, rows)

        set((state) => ({
          libraryPendingItems: [
            ...state.libraryPendingItems.filter(
              (row) => Boolean(row.isOffline) !== offline,
            ),
            ...rows,
          ].sort(compareResumes),
        }))
      }

      return rows
    }

    const [cloud, local] = await Promise.allSettled([
      readCloudItems(cache, ownerId, 'pending', active).then((rows) =>
        publish(rows, false),
      ),
      readLocalItems(cache, 'pending', active).then((rows) =>
        publish(rows, true),
      ),
    ])

    if (cloud.status === 'rejected') throw cloud.reason
    if (local.status === 'rejected') throw local.reason

    return cloud.value.concat(local.value).sort(compareResumes)
  }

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

      const cache = getQueryCache(runtime, '')
      const complete = readCompleteLibraryItems(cache)

      const offline = () =>
        client.fetchQuery({
          networkMode: 'always',
          queryKey: ['resume-library', ownerId, revision, 'offline'],
          staleTime: force ? 0 : Infinity,
          queryFn: ({ signal }) =>
            complete?.filter((item) => item.isOffline) ??
            readLocalItems(cache, 'all', () => current() && !signal.aborted),
        })

      const items =
        kind === 'offline'
          ? await offline()
          : await client.fetchQuery({
              networkMode: 'always',
              queryKey,
              staleTime: Infinity,
              queryFn: async ({ signal }) => {
                const active = () => current() && !signal.aborted

                if (complete)
                  return kind === 'options'
                    ? complete
                    : complete.filter(
                        (item) =>
                          item.derived_status === 'generating' ||
                          item.derived_status === 'failed',
                      )

                if (kind === 'options') {
                  const [cloud, local] = await Promise.all([
                    readCloudItems(cache, ownerId, 'all', active),
                    offline(),
                  ])

                  return cloud.concat(local).sort(compareResumes)
                }

                return readPending(cache, ownerId, active)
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
