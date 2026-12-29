import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { submissionState } from '@/modules/tracker/domain/process/submissions'
import {
  getJobSubmissionMaterial,
  getJobSubmissionJd,
  getJobSubmissionState,
  listJobSubmissionRevisions,
} from '@/modules/tracker/adapters/material-service'
import {
  createTrackerAccountGuard,
  getTrackerAccountScope,
  subscribeTrackerAccountScope,
  type TrackerAccountScope,
} from './account-scope'
import type { JobSubmission } from '@/modules/tracker/contracts/submissions'

const key = (scope: TrackerAccountScope, kind: string, id: string) =>
  ['tracker-submission', scope, kind, id] as const

export function submissionsQuery(scope: TrackerAccountScope, jobId: string) {
  return queryOptions({
    queryKey: key(scope, 'list', jobId),
    queryFn: () =>
      getJobSubmissionState(jobId, createTrackerAccountGuard(scope)),
    enabled: Boolean(scope.userId),
  })
}

export function submissionJdQuery(scope: TrackerAccountScope, id: string) {
  return queryOptions({
    queryKey: key(scope, 'jd', id),
    queryFn: () => getJobSubmissionJd(id, createTrackerAccountGuard(scope)),
  })
}

export function submissionHistoryQuery(scope: TrackerAccountScope, id: string) {
  return queryOptions({
    queryKey: key(scope, 'history', id),
    queryFn: () =>
      listJobSubmissionRevisions(id, createTrackerAccountGuard(scope)),
  })
}

export function submissionMaterialQuery(
  scope: TrackerAccountScope,
  id: string,
  revisionId?: string,
) {
  return queryOptions({
    queryKey: [...key(scope, 'material', id), revisionId ?? null],
    queryFn: () =>
      getJobSubmissionMaterial(
        id,
        createTrackerAccountGuard(scope),
        revisionId,
      ),
    enabled: Boolean(scope.userId),
    retryOnMount: false,
  })
}

export function notifySubmissionChanged(
  record: JobSubmission,
  records?: JobSubmission[],
) {
  const scope = getTrackerAccountScope()
  const { queryKey } = submissionsQuery(scope, record.job_id)

  client.cancelQueries({ queryKey })

  client.setQueryData(queryKey, (cached) => {
    const rows =
      records ??
      (cached?.kind === 'ready'
        ? [cached.primary, ...cached.legacy]
        : cached?.kind === 'needs-resolution'
          ? cached.legacy
          : [])

    return submissionState([
      record,
      ...rows.filter((row) => row.id !== record.id),
    ])
  })

  // 只刷新当前原件，之前的投递原件按历史修订独立缓存。
  client.resetQueries(submissionHistoryQuery(scope, record.id))

  client.resetQueries({
    queryKey: submissionMaterialQuery(scope, record.id).queryKey,
    exact: true,
  })
}

subscribeTrackerAccountScope(() =>
  client.removeQueries({ queryKey: ['tracker-submission'] }),
)
