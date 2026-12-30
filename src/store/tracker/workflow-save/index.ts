import type {
  PersistenceGet,
  PersistenceSet,
} from '@/modules/tracker/application/workflow/types'
import { createPersistenceRuntime } from './runtime'
import { createWorkflowDrafts } from '@/modules/tracker/application/commands/workflow-drafts'
import { createFieldWrites } from '@/modules/tracker/application/commands/field-writes'
import { createSubmissionActions } from '@/modules/tracker/application/commands/submission-actions'
import { createWorkflowActions } from '@/modules/tracker/application/commands/workflow-actions'
import { createJobDetails } from '@/modules/tracker/application/queries/job-details'
import { createJobPages } from '@/modules/tracker/application/queries/job-pages'
import { createJobLifecycle } from '@/modules/tracker/application/commands/job-lifecycle'

export { SubmissionRefreshError } from '@/modules/tracker/application/workflow/errors'

// 页面级队列不依赖 Drawer 挂载。整行 API 响应只接纳本次提交的字段。
export function createTrackerPersistence(
  get: PersistenceGet,
  set: PersistenceSet,
) {
  const core = createPersistenceRuntime(get, set)
  const drafts = createWorkflowDrafts(core)
  const writes = createFieldWrites(core, drafts)

  const { recordBoardSubmission, ...submissions } = createSubmissionActions(
    core,
    drafts,
    writes,
  )

  return {
    ...submissions,
    ...createWorkflowActions(core, drafts, writes, recordBoardSubmission),
    ...createJobPages(core),
    ...createJobLifecycle(core, drafts),
    ...createJobDetails(core),
  }
}
