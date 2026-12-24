import { updateCompanyLogo } from '@/modules/tracker/adapters/tracker-companies'
import { moveTrackerJob } from '@/modules/tracker/adapters/company/move-job'
import { listJobSubmissions } from '@/modules/tracker/adapters/submissions/queries'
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
  listJobSubmissions,
  readJobWorkflow,
  getCompanyDetailField,
  getCompanyProgressById,
  getTrackerJobCounts,
  getTrackerJobPage,
}

export const workflowCommands: WorkflowCommands = {
  updateCompanyLogo,
  moveTrackerJob,
  deleteCompany,
  cleanupDeletedSubmissionFiles,
  reopenTrackerProcess,
  updateCompany,
  recordJobSubmission,
}
