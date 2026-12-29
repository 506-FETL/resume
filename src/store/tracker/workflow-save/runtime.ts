import { createWorkflowRuntime } from '@/modules/tracker/application/workflow/runtime'
import type {
  PersistenceGet,
  PersistenceSet,
} from '@/modules/tracker/application/workflow/types'
import {
  workflowReads,
  workflowCommands,
} from '@/modules/tracker/adapters/jobs-service'
import {
  getTrackerAccountScope,
  assertTrackerAccountScope,
  isTrackerAccountScopeCurrent,
  createTrackerAccountGuard,
} from '../account-scope'
import { companyJobsChanged } from '../company-reads'
import { WORKFLOW_SAVE_DELAY } from './values'
import { rejectedSubmission } from './errors'

export function createPersistenceRuntime(
  get: PersistenceGet,
  set: PersistenceSet,
) {
  return createWorkflowRuntime(get, set, {
    now: () => Date.now(),
    schedule(task, delay) {
      const timer = setTimeout(task, delay)

      return () => clearTimeout(timer)
    },
    createId: () => crypto.randomUUID(),
    saveDelay: WORKFLOW_SAVE_DELAY,
    getTrackerAccountScope,
    assertTrackerAccountScope,
    isTrackerAccountScopeCurrent,
    createTrackerAccountGuard,
    companyJobsChanged,
    rejectedSubmission,
    ...workflowReads,
    ...workflowCommands,
  })
}
