import { backgroundFailure } from '@/lib/diagnostics'
import { companyJobsChanged } from '@/modules/tracker/store/company-reads'
import { assertWorkflowRevision } from '@/modules/tracker/contracts/commands'
import { WorkflowRevisionConflict } from '@/modules/tracker/contracts/errors'
import { decideJobTransition } from '@/modules/tracker/domain/process/workflow'
import { create } from 'zustand'
import {
  assertTrackerAccountScope,
  getTrackerAccountScope,
  onTrackerVisitEnd,
  subscribeTrackerAccountScope,
} from '@/modules/tracker/store/account-scope'
import { emptyTrackerPages } from '../application/queries/job-pages'
import { createTrackerPersistence } from './workflow-save'
import { createTrackerView } from './view'
import { trackerCompanyActions } from './companies'
import { notifySubmissionChanged } from './submissions'
import { filterJobs } from '@/modules/tracker/domain/process/filtering'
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
    reopenQueue: [],
    requestReopen: async (jobId, target = 'interview') => {
      const scope = getTrackerAccountScope()
      const snapshot = await persistence.prepareWorkflowCommand(jobId)

      assertTrackerAccountScope(scope)

      return new Promise<void>((resolve) => {
        if (
          snapshot.status !== 'rejected' ||
          get().reopenQueue.some((request) => request.jobId === jobId)
        )
          return resolve()

        set((state) => ({
          reopenQueue: [
            ...state.reopenQueue,
            {
              jobId,
              target,
              eventId: crypto.randomUUID(),
              expectedRevision: snapshot.revision,
              expectedArchived: snapshot.archived,
              resolve,
            },
          ],
        }))
      })
    },
    finishReopen: () => {
      const current = get().reopenQueue[0]

      set((state) => ({ reopenQueue: state.reopenQueue.slice(1) }))
      current?.resolve()
    },
    submissionQueue: [],
    requestSubmission: async (jobId) => {
      const scope = getTrackerAccountScope()
      const snapshot = await persistence.prepareWorkflowCommand(jobId)

      assertTrackerAccountScope(scope)

      return new Promise<void>((resolve) => {
        if (get().submissionQueue.some((request) => request.jobId === jobId))
          return resolve()

        set((state) => ({
          submissionQueue: [
            ...state.submissionQueue,
            {
              id: crypto.randomUUID(),
              jobId,
              expectedWorkflowRevision: snapshot.revision,
              resolve,
            },
          ],
        }))
      })
    },
    finishSubmission: () => {
      const current = get().submissionQueue[0]

      set((state) => ({
        submissionQueue: state.submissionQueue.slice(1),
      }))

      current?.resolve()
    },
    changeJobStatus: async (id, target, fields = {}, expectedRevision) => {
      const scope = getTrackerAccountScope()
      let job = get().jobs.find((row) => row.id === id)

      if (!job) {
        await get().ensureJobLoaded(id)
        assertTrackerAccountScope(scope)
        job = get().jobs.find((row) => row.id === id)
      }
      if (!job) throw new Error('该职位已删除或不可用')

      if (
        expectedRevision !== undefined &&
        job.workflow_revision !== expectedRevision
      )
        throw new WorkflowRevisionConflict()

      const decision = decideJobTransition(job, target)

      if (decision.kind === 'reopen')
        return get().requestReopen(id, decision.target)
      if (decision.kind === 'record-submission')
        return get().requestSubmission(id)

      if (job.workflowLoaded === false) {
        const origin = job.workflow_revision

        await get().ensureJobLoaded(id)
        assertTrackerAccountScope(scope)

        const loaded = get().jobs.find((row) => row.id === id)

        if (!loaded || origin === undefined)
          throw new WorkflowRevisionConflict()

        assertWorkflowRevision(loaded, origin)
      }

      const snapshot = await persistence.prepareWorkflowCommand(id)

      assertTrackerAccountScope(scope)

      return persistence.changeJobStatus(id, target, fields, snapshot.revision)
    },
    // 初始状态
    jobs: [],
    accountScope: getTrackerAccountScope(),
    viewMode: 'board',
    loading: false,
    error: null,
    isInitialized: false,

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
    drawerWorkflowRead: null,
    selectedJob: null,
    drawerOpen: false,
    addDrawerOpen: false,
    referralSourceId: null,

    // 共享状态操作
    ...createTrackerView(set),
    setFocusedOnly: (value) =>
      set({ focusedOnly: value, boardTarget: null, selectedIds: new Set() }),
    toggleJobFocus: async (id, focused, original) => {
      const scope = getTrackerAccountScope()

      await get().saveJobFields(
        id,
        { focused_at: focused ? new Date().toISOString() : null },
        { focused_at: original },
      )

      assertTrackerAccountScope(scope)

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
    selectAll: async () => {
      const before = get()

      if (!before.scopeComplete) await before.ensureAllJobs()

      const state = get()

      if (
        !state.isSelectMode ||
        !state.scopeComplete ||
        !state.queryPeriod ||
        before.queryPeriod !== state.queryPeriod ||
        before.accountScope !== state.accountScope ||
        before.showArchived !== state.showArchived ||
        before.filterStatus !== state.filterStatus ||
        before.metricFilter !== state.metricFilter ||
        before.searchKeyword !== state.searchKeyword ||
        before.filterCompanyId !== state.filterCompanyId ||
        before.focusedOnly !== state.focusedOnly
      )
        return

      const period = state.queryPeriod

      set((state) => {
        const inRange = state.jobs.filter((job) => state.viewJobIds.has(job.id))

        const selectableJobs = filterJobs(
          period,
          state.filterCompanyId
            ? inRange.filter(
                (job) => job.tracker_company_id === state.filterCompanyId,
              )
            : inRange,
          state.filterStatus,
          state.searchKeyword,
          state.showArchived,
          state.metricFilter,
          state.focusedOnly,
        )

        return {
          selectedIds: selectableJobs.every((job) =>
            state.selectedIds.has(job.id),
          )
            ? new Set()
            : new Set(selectableJobs.map((job) => job.id)),
        }
      })
    },
    openJobDrawer: (job) => {
      const current = get().jobs.find(
        (row) =>
          row.id === job.id && row.user_id === getTrackerAccountScope().userId,
      )

      if (!current) return

      cancelPendingDrawerOpen()

      const previousId = get().selectedJob?.id

      if (previousId && previousId !== job.id)
        get().flushWorkflow(previousId).catch(backgroundFailure.save)

      const drawerWorkflowRead = get().ensureJobLoaded(job.id)

      drawerWorkflowRead.catch(backgroundFailure.request)
      set({ selectedJob: current, drawerOpen: false, drawerWorkflowRead })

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

      for (const row of get().jobs) {
        if (idsSet.has(row.id))
          companyJobsChanged(row.tracker_company_id, row.status)
      }

      get().resetCompanyOptions()
      get().invalidateJobs(idsSet)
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
    prependJob: (job, scope) => {
      assertTrackerAccountScope(scope)

      if (job.user_id !== scope.userId) throw new Error('职位不属于当前账号')

      get().rememberJob(job)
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

onTrackerVisitEnd(() => useTrackerStore.getState().resetJobPages())

// 即使页面已卸载，身份变化也必须同步终止旧队列；这里不发起网络请求。
subscribeTrackerAccountScope(() => {
  useTrackerStore.getState().reopenQueue.forEach((request) => request.resolve())

  useTrackerStore
    .getState()
    .submissionQueue.forEach((request) => request.resolve())

  cancelPendingDrawerOpen()
  useTrackerStore.getState().resetPersistence()
  useTrackerStore.getState().resetJobPages()

  useTrackerStore.setState({
    ...emptyTrackerPages,
    accountScope: getTrackerAccountScope(),
    submissionQueue: [],
    reopenQueue: [],
    jobs: [],
    drawerWorkflowRead: null,
    selectedJob: null,
    selectedIds: new Set(),
    isSelectMode: false,
    drawerOpen: false,
    addDrawerOpen: false,
    saveStates: {},
    loading: false,
    error: null,
    isInitialized: false,
    searchKeyword: '',
    filterStatus: null,
    metricFilter: null,
    boardTarget: null,
    showArchived: false,
    filterCompanyId: null,
    focusedOnly: false,
    groupByCompany: false,
    referralSourceId: null,
  })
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
