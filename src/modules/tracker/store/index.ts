import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { backgroundFailure } from '@/lib/diagnostics'
import { companyJobsChanged } from '@/modules/tracker/store/company-reads'
import { assertWorkflowRevision } from '@/modules/tracker/contracts/commands'
import { WorkflowRevisionConflict } from '@/modules/tracker/contracts/errors'
import { decideJobTransition } from '@/modules/tracker/domain/process/workflow'
import { create } from 'zustand'
import { createTrackerPersistence } from './workflow-save'
import { createTrackerView } from './view'
import { trackerCompanyActions } from './companies'
import { notifySubmissionChanged } from './submissions'
import type { TrackerStore } from './types'

let pendingDrawerOpenFrame: number | null = null

function cancelPendingDrawerOpen() {
  if (pendingDrawerOpenFrame === null) return

  cancelAnimationFrame(pendingDrawerOpenFrame)
  pendingDrawerOpenFrame = null
}

const useTrackerStore = create<TrackerStore>()((set, get) => {
  const persistence = createTrackerPersistence(get, set)

  return {
    ...persistence,
    ...trackerCompanyActions,
    notifySubmissionChanged,
    correctJobStatus: (...args) => get().changeJobStatus(...args),
    reopenRequest: null,
    requestReopen: async (jobId, target = 'interview') => {
      const snapshot = await persistence.prepareWorkflowCommand(jobId)

      if (snapshot.status !== 'rejected' || get().reopenRequest) return

      return new Promise<void>((resolve) =>
        set({
          reopenRequest: {
            jobId,
            target,
            expectedArchived: snapshot.archived,
            resolve,
          },
        }),
      )
    },
    finishReopen: () => {
      get().reopenRequest?.resolve()
      set({ reopenRequest: null })
    },
    submissionRequest: null,
    requestSubmission: async (jobId) => {
      if (get().submissionRequest) return

      return new Promise<void>((resolve) =>
        set({
          submissionRequest: {
            id: crypto.randomUUID(),
            jobId,
            resolve,
          },
        }),
      )
    },
    finishSubmission: () => {
      get().submissionRequest?.resolve()
      set({ submissionRequest: null })
    },
    changeJobStatus: async (id, target, fields = {}) => {
      let job = get().findJob(id)

      if (!job) {
        await get().ensureJobLoaded(id)
        job = get().findJob(id)
      }
      if (!job) throw new Error('该职位已删除或不可用')

      const decision = decideJobTransition(job, target)

      if (decision.kind === 'reopen')
        return get().requestReopen(id, decision.target)
      if (decision.kind === 'record-submission')
        return get().requestSubmission(id)

      if (job.workflowLoaded === false) {
        await get().ensureJobLoaded(id)

        const loaded = get().findJob(id)

        if (!loaded || job.workflow_revision === undefined)
          throw new WorkflowRevisionConflict()

        assertWorkflowRevision(loaded, job.workflow_revision)
      }

      return persistence.changeJobStatus(id, target, fields)
    },
    // 初始状态
    jobs: [],
    viewMode: 'board',

    // 看板 UI
    rejectedCollapsed: true,

    // 选择模式
    selectedIds: new Set(),
    isSelectMode: false,

    // 筛选
    filterStatus: null,
    metricFilter: null,
    searchKeyword: '',
    showArchived: false,
    filterCompanyId: null,
    focusedOnly: false,
    groupByCompany: false,

    // 排序
    sortBy: 'updated',
    sortDir: 'desc',

    // Drawer
    selectedJob: null,
    drawerOpen: false,
    addDrawerOpen: false,
    referralSourceId: null,

    // 共享状态操作
    ...createTrackerView(set),
    setFocusedOnly: (value) =>
      set({ focusedOnly: value, boardTarget: null, selectedIds: new Set() }),
    toggleJobFocus: async (id, focused) => {
      await get().saveJobFields(id, {
        focused_at: focused ? new Date().toISOString() : null,
      })

      if (get().focusedOnly && !focused) {
        const selectedIds = new Set(get().selectedIds)

        selectedIds.delete(id)
        set({ selectedIds })
      }
    },
    setSearchKeyword: (keyword) =>
      set({
        searchKeyword: keyword,
        boardTarget: null,
        selectedIds: new Set(),
      }),
    setShowArchived: (value) =>
      set({ showArchived: value, boardTarget: null, selectedIds: new Set() }),
    setFilterCompanyId: (id) =>
      set({ filterCompanyId: id, boardTarget: null, selectedIds: new Set() }),
    setGroupByCompany: (value) => set({ groupByCompany: value }),
    setSort: (sortBy) =>
      set((state) =>
        state.sortBy === sortBy
          ? { sortDir: state.sortDir === 'asc' ? 'desc' : 'asc' }
          : { sortBy, sortDir: 'desc' },
      ),
    toggleRejectedCollapsed: () =>
      set((state) => ({ rejectedCollapsed: !state.rejectedCollapsed })),
    enterSelectMode: () => set({ isSelectMode: true, selectedIds: new Set() }),
    exitSelectMode: () => set({ isSelectMode: false, selectedIds: new Set() }),
    toggleSelect: (id) => {
      set((state) => {
        const nextSelectedIds = new Set(state.selectedIds)

        if (nextSelectedIds.has(id)) {
          nextSelectedIds.delete(id)
        } else {
          nextSelectedIds.add(id)
        }

        return { selectedIds: nextSelectedIds }
      })
    },
    openJobDrawer: (job) => {
      const current = get().findJob(job.id)

      if (!current) return

      cancelPendingDrawerOpen()

      const previousId = get().selectedJob?.id

      if (previousId && previousId !== job.id)
        get().flushWorkflow(previousId).catch(backgroundFailure.save)

      set({ selectedJob: current, drawerOpen: false })

      if (current.workflowLoaded === false)
        client.prefetchQuery(get().jobDetailQuery(current.id))

      // 先确定当前职位，再在下一帧打开抽屉，避免快速换选展示上一条记录。
      pendingDrawerOpenFrame = requestAnimationFrame(() => {
        pendingDrawerOpenFrame = null

        set((state) =>
          state.selectedJob?.id === job.id ? { drawerOpen: true } : {},
        )
      })
    },
    closeJobDrawer: () => {
      cancelPendingDrawerOpen()

      const id = get().selectedJob?.id

      if (id) get().flushWorkflow(id).catch(backgroundFailure.save)

      set({ drawerOpen: false })
    },
    openAddDrawer: (sourceJob) =>
      set({ addDrawerOpen: true, referralSourceId: sourceJob?.id ?? null }),
    closeAddDrawer: () => set({ addDrawerOpen: false, referralSourceId: null }),
    removeJobs: (ids) => {
      const idsSet = ids instanceof Set ? ids : new Set(ids)

      get().resetCompanyOptions()
      get().invalidateJobs(idsSet)
      get().refreshJobPages()
      get().refreshJobCounts()

      set((state) => {
        const deletingSelectedJob = state.selectedJob
          ? idsSet.has(state.selectedJob.id)
          : false

        const nextSelectedIds = new Set(
          Array.from(state.selectedIds).filter((id) => !idsSet.has(id)),
        )

        return {
          jobs: state.jobs.filter((job) => !idsSet.has(job.id)),
          selectedIds: nextSelectedIds,
          saveStates: Object.fromEntries(
            Object.entries(state.saveStates).filter(([id]) => !idsSet.has(id)),
          ),
          isSelectMode: state.isSelectMode && nextSelectedIds.size > 0,
          selectedJob: deletingSelectedJob ? null : state.selectedJob,
          drawerOpen: deletingSelectedJob ? false : state.drawerOpen,
        }
      })
    },
    prependJob: (job) => {
      get().refreshJobPages()
      get().refreshJobCounts()

      set((state) => ({
        jobs: [
          get().acceptNewJob(job),
          ...state.jobs.filter((row) => row.id !== job.id),
        ],
        saveStates: {
          ...state.saveStates,
          [job.id]: { status: 'idle', error: null },
        },
      }))

      get().resetCompanyOptions()
      companyJobsChanged(job.tracker_company_id, undefined, job.status)
    },
  }
})

export default useTrackerStore

export function showFocusedTrackerJobs() {
  const state = useTrackerStore.getState()

  if (
    state.focusedOnly &&
    !state.searchKeyword &&
    !state.metricFilter &&
    !state.boardTarget &&
    !state.filterCompanyId &&
    !state.showArchived &&
    !state.filterStatus &&
    !state.selectedIds.size
  )
    return

  useTrackerStore.setState({
    showArchived: false,
    filterCompanyId: null,
    filterStatus: null,
    metricFilter: null,
    boardTarget: null,
    searchKeyword: '',
    selectedIds: new Set(),
    focusedOnly: true,
  })
}
