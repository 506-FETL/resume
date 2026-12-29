import { reportPendingRestores } from './readers'
import type { ResumeHistoryVersionListItem } from '@/modules/resume/contracts/history'
import { HISTORY_PAGE_SIZE } from '@/modules/resume/contracts/history-list'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { isCancelledError } from '@tanstack/react-query'
import { pageKey, timelineKey, timelineQuery } from './queries'
import {
  DEFAULT_VERSION_FILTER,
  type VersionFilterCriteria,
} from '../../filter'
import type { Get, HistoryRuntime, Set, TimelinePage } from './types'

export const initialTimeline = {
  versions: [],
  timelineVersions: [],
  latestVersion: null,
  versionSummaryReady: false,
  versionTotal: null,
  matchingVersions: null,
  versionFilter: DEFAULT_VERSION_FILTER,
  versionPage: 0,
  versionsLoaded: false,
  versionsLoading: false,
  versionsError: null,
}

export function mergeVersions(
  known: ResumeHistoryVersionListItem[],
  received: ResumeHistoryVersionListItem[],
) {
  const ids = new Set(received.map((version) => version.id))

  return [...received, ...known.filter((version) => !ids.has(version.id))]
}

export function visiblePage(result: TimelinePage) {
  return {
    timelineVersions: result.items,
    matchingVersions: result.total,
    versionsLoaded: true,
    versionsLoading: false,
    versionsError: null,
  }
}

export async function showVersionPage(
  runtime: HistoryRuntime,
  set: Set,
  get: Get,
  filter: VersionFilterCriteria,
  page: number,
) {
  const { resumeId, versionFilter, versionPage } = get()

  if (!resumeId) return

  const key = pageKey(filter, page)
  const samePage = key === pageKey(versionFilter, versionPage)
  const query = timelineQuery(runtime, resumeId, filter, page)
  const cached = client.getQueryData(query.queryKey)
  const summaryReady = get().versionSummaryReady

  set({
    versionFilter: filter,
    versionPage: page,
    ...(cached
      ? {
          ...visiblePage(cached),
          versionsLoading: !summaryReady,
          versions: mergeVersions(get().versions, cached.items),
        }
      : {
          ...(!samePage && {
            versionsLoaded: false,
            timelineVersions: [],
            ...(pageKey(filter, 0) !== pageKey(versionFilter, 0) && {
              matchingVersions: null,
            }),
          }),
          versionsLoading: true,
          versionsError: null,
        }),
  })

  if (cached && summaryReady) return

  const isVisible = () =>
    key === pageKey(get().versionFilter, get().versionPage)

  try {
    const result = await client.fetchQuery(query)

    if (client.getQueryData(query.queryKey) !== result) return

    const lastPage = Math.max(
      0,
      Math.ceil(result.total / HISTORY_PAGE_SIZE) - 1,
    )

    if (page > lastPage) client.removeQueries(query)
    if (!isVisible()) return

    const unfiltered =
      !filter.keyword.trim() && filter.source === 'all' && !filter.milestoneOnly

    if (
      unfiltered &&
      get().versionTotal !== null &&
      get().versionTotal !== result.total
    )
      client.removeQueries({
        queryKey: timelineKey(runtime, resumeId),
        predicate: (q) => q.queryKey.at(-1) !== key,
      })

    if (runtime.replaceKnownVersions && page === 0)
      reportPendingRestores(runtime.accountId, resumeId, result.pending)

    const known = runtime.replaceKnownVersions ? [] : get().versions

    runtime.replaceKnownVersions = false

    set({
      versions: mergeVersions(known, result.items),
      ...(unfiltered && { versionTotal: result.total }),
      latestVersion: result.latest,
      versionSummaryReady: true,
    })

    if (page > lastPage) {
      if (isVisible())
        await showVersionPage(runtime, set, get, filter, lastPage)

      return
    }

    if (isVisible()) set(visiblePage(result))
  } catch (error) {
    if (
      !isCancelledError(error) &&
      isVisible() &&
      client.getQueryState(query.queryKey)?.error === error
    )
      set({
        versionsLoading: false,
        versionsError:
          error instanceof Error ? error.message : '版本记录加载失败',
      })
  }
}
