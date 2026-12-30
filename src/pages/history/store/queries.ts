import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { resumeChanges } from '@/modules/resume/application/changes'
import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  getResumeHistoryResume,
  getResumeHistoryVersionSnapshot,
} from '@/modules/template/application/resume-history'
import { listHistoryVersionPage } from '@/modules/resume/adapters/history/queries/timeline'
import { DEFAULT_VERSION_FILTER } from '../filter'
import {
  buildCurrentResume,
  normalizeHistoryVersionListItem,
} from '../utils/versions'

export function currentQuery(owner: string, resumeId: string) {
  return queryOptions({
    queryKey: ['history', 'current', owner, resumeId],
    queryFn: async () =>
      buildCurrentResume(await getResumeHistoryResume(resumeId)),
  })
}

export function snapshotQuery(owner: string, resumeId: string, id: number) {
  return queryOptions({
    queryKey: ['history', 'snapshot', owner, resumeId, id],
    queryFn: () => getResumeHistoryVersionSnapshot(id, resumeId),
    staleTime: Infinity,
    retryOnMount: false,
    structuralSharing: false,
  })
}

export function timelineQuery(
  owner: string,
  resumeId: string,
  filter = DEFAULT_VERSION_FILTER,
  page = 0,
) {
  const criteria = { ...filter, keyword: filter.keyword.trim().toLowerCase() }

  return queryOptions({
    queryKey: ['history', 'pages', owner, resumeId, criteria, page],
    queryFn: async () => {
      const result = await listHistoryVersionPage(resumeId, criteria, page)

      return {
        ...result,
        items: result.items.map(normalizeHistoryVersionListItem),
      }
    },
  })
}

export function preloadHistory(owner: string, resumeId: string) {
  return Promise.all([
    client.prefetchQuery(currentQuery(owner, resumeId)),
    client.prefetchQuery(timelineQuery(owner, resumeId)),
  ])
}

subscribeResumeReadChanges((id) =>
  client.invalidateQueries({
    queryKey: ['history', 'current'],
    predicate: (query) => !id || query.queryKey[3] === id,
    refetchType: 'none',
  }),
)

resumeChanges.subscribe((owner, change) => {
  if (change === 'version')
    client.invalidateQueries({
      queryKey: ['history', 'pages', owner],
      refetchType: 'none',
    })
})
