import { queryOptions } from '@tanstack/react-query'
import { getResumeHistoryVersionSnapshot } from './resume-history'

export function snapshotQuery(owner: string, resumeId: string, id: number) {
  return queryOptions({
    queryKey: ['history', 'snapshot', owner, resumeId, id],
    queryFn: () => getResumeHistoryVersionSnapshot(id, resumeId),
    staleTime: Infinity,
    retryOnMount: false,
    structuralSharing: false,
  })
}
