import { queryOptions } from '@tanstack/react-query'
import { getResumeHistoryVersionSnapshot } from '@/modules/template/application/resume-history'
import { listHistoryVersionPage } from '@/modules/resume/adapters/history/queries/timeline'
import useUserStore from '@/modules/identity/store'
import type { VersionFilterCriteria } from '../../filter'
import { normalizeHistoryVersionListItem } from '../../utils/versions'
import type { HistoryRuntime, TimelinePage } from './types'

export function snapshotQuery(
  resumeId: string,
  generation: number,
  id: number,
) {
  const owner = useUserStore.getState().currentUser?.id

  return queryOptions({
    queryKey: ['history', 'snapshot', owner, resumeId, generation, id],
    queryFn: () => getResumeHistoryVersionSnapshot(id, resumeId),
    staleTime: Infinity,
    retryOnMount: false,
    structuralSharing: false,
  })
}

export function pageKey(filter: VersionFilterCriteria, page: number) {
  return JSON.stringify([
    filter.keyword.trim().toLowerCase(),
    filter.source,
    filter.milestoneOnly,
    filter.sort,
    page,
  ])
}

export const timelineKey = (runtime: HistoryRuntime, resumeId: string | null) =>
  ['history', 'pages', runtime.accountId, resumeId, runtime.requestId] as const

export function timelineQuery(
  runtime: HistoryRuntime,
  resumeId: string,
  filter: VersionFilterCriteria,
  page: number,
) {
  return queryOptions({
    queryKey: [...timelineKey(runtime, resumeId), pageKey(filter, page)],
    queryFn: async (): Promise<TimelinePage> => {
      const { items, total, latest, pending } = await listHistoryVersionPage(
        resumeId,
        filter,
        page,
      )

      return {
        items: items.map(normalizeHistoryVersionListItem),
        total,
        latest,
        pending,
        filter,
        page,
      }
    },
    staleTime: Infinity,
  })
}
