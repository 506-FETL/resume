import { createSubmissionSession } from '@/modules/tracker/application/commands/submission-session'
import { listJobSubmissions } from '@/composition/tracker/submissions'
import { correctJobSubmissionMaterial } from '@/composition/tracker/submission-commands'
import { readOwnedResumeRevision } from '@/composition/resume/content/owned-content'
import useTrackerStore from '@/store/tracker'
import {
  createTrackerAccountGuard,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'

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
