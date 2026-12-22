import { createWorkflowRuntime } from '@/modules/tracker/application/workflow/runtime'
import type {
  PersistenceGet,
  PersistenceSet,
} from '@/modules/tracker/application/workflow/types'
import {
  getTrackerJobCounts,
  getTrackerJobPage,
} from '@/modules/tracker/adapters/company/tracker-pages'
import {
  getCompanies,
  getCompanyProgressById,
  getCompanyDetailField,
} from '@/modules/tracker/adapters/company/queries'
import {
  updateCompany,
  deleteCompany,
  reassignTrackerProcess,
  reopenTrackerProcess,
} from '@/modules/tracker/adapters/company/mutations'
import { recordJobSubmission } from '@/modules/tracker/adapters/submissions'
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
    createId: () => crypto.randomUUID(),
    saveDelay: WORKFLOW_SAVE_DELAY,
    getTrackerAccountScope,
    assertTrackerAccountScope,
    isTrackerAccountScopeCurrent,
    createTrackerAccountGuard,
    companyJobsChanged,
    rejectedSubmission,
    getCompanies: (...args) => getCompanies(...args),
    getCompanyProgressById: (...args) => getCompanyProgressById(...args),
    getCompanyDetailField: (...args) => getCompanyDetailField(...args),
    getTrackerJobCounts: (...args) => getTrackerJobCounts(...args),
    getTrackerJobPage: (...args) => getTrackerJobPage(...args),
    updateCompany: (...args) => updateCompany(...args),
    deleteCompany: (...args) => deleteCompany(...args),
    reassignTrackerProcess: (...args) => reassignTrackerProcess(...args),
    reopenTrackerProcess: (...args) => reopenTrackerProcess(...args),
    recordJobSubmission: (...args) => recordJobSubmission(...args),
  })
}
