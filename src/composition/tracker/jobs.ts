import type {
  WorkflowCommands,
  WorkflowReads,
} from '@/modules/tracker/application/workflow/ports'
import {
  readJobWorkflow,
  getCompanyDetailField,
  getCompanyProgressById,
} from '@/modules/tracker/adapters/company/queries'
import {
  getTrackerJobCounts,
  getTrackerJobPage,
} from '@/modules/tracker/adapters/company/tracker-pages'
import {
  deleteCompany,
  reopenTrackerProcess,
  updateCompany,
} from '@/modules/tracker/adapters/company/mutations'
import {
  cleanupDeletedSubmissionFiles,
  recordJobSubmission,
} from '@/modules/tracker/adapters/submissions/commands'

export const workflowReads: WorkflowReads = {
  readJobWorkflow,
  getCompanyDetailField,
  getCompanyProgressById,
  getTrackerJobCounts,
  getTrackerJobPage,
}

export const workflowCommands: WorkflowCommands = {
  deleteCompany,
  cleanupDeletedSubmissionFiles,
  reopenTrackerProcess,
  updateCompany,
  recordJobSubmission,
}
