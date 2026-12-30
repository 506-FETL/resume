import { createContext, use, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { HISTORY_PAGE_SIZE } from '@/modules/resume/contracts/history-list'
import { isResumeNotFoundError } from '@/modules/resume/contracts/identity'
import { DEFAULT_VERSION_FILTER, type VersionFilterCriteria } from '../filter'
import { currentQuery, timelineQuery } from './queries'
import { useVersionActions } from './version-actions'

export function useHistoryData(owner: string, resumeId: string) {
  const [location, setLocation] = useState({
    filter: DEFAULT_VERSION_FILTER,
    page: 0,
  })

  const { filter, page } = location
  const enabled = !!owner && !!resumeId

  const current = useQuery(
    { ...currentQuery(owner, resumeId), enabled },
    client,
  )

  const timeline = useQuery(
    { ...timelineQuery(owner, resumeId, filter, page), enabled },
    client,
  )

  const filtered =
    !!filter.keyword.trim() || filter.source !== 'all' || filter.milestoneOnly

  const first = useQuery(
    { ...timelineQuery(owner, resumeId), enabled: enabled && filtered },
    client,
  )

  const missing = isResumeNotFoundError(current.error)
  const items = timeline.data?.items ?? []
  const summary = filtered ? first.data : (timeline.data ?? first.data)
  const versionTotal = summary?.total ?? null
  const latestVersion = summary?.latest ?? null
  const versionSummaryReady = !!summary && !timeline.isError

  const actions = useVersionActions(
    owner,
    resumeId,
    latestVersion?.content_hash,
  )

  const selected =
    items.find((row) => row.id === actions.selected?.id) ?? actions.selected

  const last = Math.max(
    0,
    Math.ceil((timeline.data?.total ?? 0) / HISTORY_PAGE_SIZE) - 1,
  )

  useEffect(() => {
    if (timeline.data && page > last) setLocation({ filter, page: last })
  }, [timeline.data, filter, page, last])

  return {
    ...actions,
    owner,
    resumeId,
    selected,
    currentResume: missing ? null : (current.data ?? null),
    currentResumeLoading: current.isFetching,
    currentResumeMissing: missing,
    currentResumeError: current.error?.message ?? null,
    reloadCurrentResume: () => current.refetch(),
    versionFilter: filter,
    versionPage: page,
    timelineVersions: items,
    versions:
      first.data?.items.length === versionTotal ? first.data.items : items,
    latestEntry:
      items.find((row) => row.id === latestVersion?.id) ??
      first.data?.items.find((row) => row.id === latestVersion?.id),
    matchingVersions: timeline.data?.total ?? null,
    versionTotal,
    latestVersion,
    versionSummaryReady,
    versionsLoaded: !!timeline.data,
    versionsLoading: timeline.isFetching,
    versionsError: timeline.error?.message ?? null,
    reloadVersions: () => timeline.refetch(),
    showVersionPage: (filter: VersionFilterCriteria, page: number) =>
      setLocation({ filter, page }),
  }
}

export const HistoryContext = createContext<ReturnType<
  typeof useHistoryData
> | null>(null)

export default function useHistory() {
  const history = use(HistoryContext)

  if (!history) throw new Error('缺少历史版本上下文')

  return history
}
