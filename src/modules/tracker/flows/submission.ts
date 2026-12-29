import { createSubmissionSession } from '@/modules/tracker/application/commands/submission-session'
import {
  listJobSubmissions,
  correctJobSubmissionMaterial,
} from '@/modules/tracker/adapters/material-service'
import { readOwnedResumeRevision } from '@/modules/resume/adapters/supabase/owned-metadata'
import useTrackerStore from '@/modules/tracker/store'
import {
  createTrackerAccountGuard,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/modules/tracker/store/account-scope'

export function openSubmission(
  target: Parameters<typeof createSubmissionSession>[0],
) {
  const scope = getTrackerAccountScope()
  const guard = createTrackerAccountGuard(scope)
  const state = useTrackerStore.getState

  return createSubmissionSession(target, {
    owner: scope.userId,
    current: () => isTrackerAccountScopeCurrent(scope),
    record: (input) => state().recordSubmission(input),
    readResumeRevision: readOwnedResumeRevision,
    correct: (id, fields) => correctJobSubmissionMaterial(id, fields, guard),
    list: (jobId) => listJobSubmissions(jobId, guard),
    refresh: (jobId) => state().refreshSubmissionJob(jobId),
    accept: (record, rows) => state().notifySubmissionChanged(record, rows),
  })
}
