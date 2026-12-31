import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import {
  getJobSubmissionMaterial,
  getJobSubmissionJd,
  getJobSubmission,
  listJobSubmissionRevisions,
} from '@/modules/tracker/adapters/material-service'
import type { JobSubmission } from '@/modules/tracker/contracts/submissions'

const key = (owner: string | null, kind: string, id: string) =>
  ['tracker-submission', owner, kind, id] as const

export function submissionsQuery(owner: string | null, jobId: string) {
  return queryOptions({
    queryKey: key(owner, 'list', jobId),
    queryFn: () => getJobSubmission(jobId),
    enabled: Boolean(owner),
  })
}

export function submissionJdQuery(owner: string | null, id: string) {
  return queryOptions({
    queryKey: key(owner, 'jd', id),
    queryFn: () => getJobSubmissionJd(id),
  })
}

export function submissionHistoryQuery(owner: string | null, id: string) {
  return queryOptions({
    queryKey: key(owner, 'history', id),
    queryFn: () => listJobSubmissionRevisions(id),
  })
}

export function submissionMaterialQuery(
  owner: string | null,
  id: string,
  revisionId?: string,
) {
  return queryOptions({
    queryKey: [...key(owner, 'material', id), revisionId ?? null],
    queryFn: () => getJobSubmissionMaterial(id, revisionId),
    enabled: Boolean(owner),
    retryOnMount: false,
  })
}

export function notifySubmissionChanged(record: JobSubmission) {
  const owner = record.user_id
  const { queryKey } = submissionsQuery(owner, record.job_id)

  client.cancelQueries({ queryKey })
  client.setQueryData(queryKey, record)

  // 只刷新当前原件，之前的投递原件按历史修订独立缓存。
  client.resetQueries(submissionHistoryQuery(owner, record.id))

  client.resetQueries({
    queryKey: submissionMaterialQuery(owner, record.id).queryKey,
    exact: true,
  })
}
