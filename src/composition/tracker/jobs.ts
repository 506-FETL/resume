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

export {
  listTrackerCompanies,
  readCompanyPositionHints,
  updateTrackerCompanyPolicy,
} from '@/modules/tracker/adapters/tracker-companies'

export {
  listCompanyMembers,
  readCompanyFacts,
} from '@/modules/tracker/adapters/company/process-reads'

export { createCompany } from '@/modules/tracker/adapters/company/mutations'

export { extractJobProfile } from '@/modules/tracker/adapters/job-profile'

export {
  getCompanyById,
  getCompanySummaryById,
  listAssistantJobOverviews,
  listAssistantJobs,
} from '@/modules/tracker/adapters/company/assistant-reads'
