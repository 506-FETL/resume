import { vi } from 'vitest'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import { job } from '../../../domain/process/__SPEC__/job'
import { normalizeJobWorkflow } from '../../../domain/process/workflow'
import type { JobApplication } from '../../../contracts/jobs'
import { createWorkflowRuntime } from '../../workflow/runtime'
import type { PersistenceState } from '../../workflow/types'
import type { WorkflowPorts } from '../../workflow/ports'
import { createFieldWrites } from '../field-writes'
import { createJobLifecycle } from '../job-lifecycle'
import { createSubmissionActions } from '../submission-actions'
import { createWorkflowDrafts } from '../workflow-drafts'
import { createWorkflowActions } from '../workflow-actions'

export const id = 'job'

export const now = new Date('2026-02-10T00:15:00')

export const scope = { userId: 'me', generation: 1 }

export function setup(initial: Partial<JobApplication> = {}) {
  const current = normalizeJobWorkflow(
    job(id, { workflow_revision: 4, ...initial }),
  )

  const state: Partial<PersistenceState> = {
    jobs: [current],
    selectedJob: current,
    saveStates: {},
    rememberJob: vi.fn(),
    refreshJobCounts: vi.fn(),
    resetCompanyOptions: vi.fn(),
    removeJobs: vi.fn(),
  }

  const save: WorkflowPorts['updateCompany'] = async (
    _,
    patch,
    _guard,
    original,
  ) => ({
    ...original,
    ...patch,
    workflow_revision: original.workflow_revision! + 1,
    updated_at: now.toISOString(),
  })

  const updateCompany = vi.fn(save)

  const getCompanyProgressById =
    vi.fn<WorkflowPorts['getCompanyProgressById']>()

  const deleteCompany = vi.fn<WorkflowPorts['deleteCompany']>()

  const ports = {
    updateCompany,
    updateCompanyLogo: vi.fn<WorkflowPorts['updateCompanyLogo']>(),
    moveTrackerJob: vi.fn<WorkflowPorts['moveTrackerJob']>(),
    listJobSubmissions: vi.fn<WorkflowPorts['listJobSubmissions']>(),
    getCompanyProgressById,
    deleteCompany,
    now: () => now.getTime(),
    saveDelay: 500,
    schedule: () => vi.fn(),
    createId: () => 'event-id',
    getTrackerAccountScope: () => scope,
    assertTrackerAccountScope: vi.fn(),
    createTrackerAccountGuard: () => vi.fn(),
    companyJobsChanged: vi.fn(),
    readJobWorkflow: vi.fn(),
    getCompanyDetailField: vi.fn(),
    getTrackerJobCounts: vi.fn(),
    getTrackerJobPage: vi.fn(),
    cleanupDeletedSubmissionFiles: vi.fn(),
    reopenTrackerProcess: vi.fn(),
    recordJobSubmission: vi.fn<WorkflowPorts['recordJobSubmission']>(),
    isTrackerAccountScopeCurrent: vi.fn(),
    rejectedSubmission: vi.fn(),
  } satisfies WorkflowPorts

  const get = () => state as PersistenceState

  const core = createWorkflowRuntime(
    get,
    (change) => {
      Object.assign(
        state,
        typeof change === 'function' ? change(get()) : change,
      )
    },
    ports,
  )

  const drafts = createWorkflowDrafts(core)
  const writes = createFieldWrites(core, drafts)

  function holdNextSave() {
    const started = deferred<void>()
    const receipt = deferred<void>()

    updateCompany.mockImplementationOnce(async (...args) => {
      started.resolve()
      await receipt.promise

      return save(...args)
    })

    return { started: started.promise, ...receipt }
  }

  const { recordBoardSubmission, ...submissions } = createSubmissionActions(
    core,
    drafts,
    writes,
  )

  const lifecycle = createJobLifecycle(core, drafts)

  const workflow = createWorkflowActions(
    core,
    drafts,
    writes,
    recordBoardSubmission,
  )

  state.boardMoves = workflow.boardMoves
  state.ensureJobLoaded = lifecycle.ensureJobLoaded
  state.notifySubmissionChanged = vi.fn()

  return {
    ...workflow,
    ...lifecycle,
    ...submissions,
    ...ports,
    holdNextSave,
    get,
    current: () => core.find(id)!,
    refresh: (patch: Partial<JobApplication>) => core.merge(id, patch, true),
  }
}
