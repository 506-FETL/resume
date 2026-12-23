import { companyJobsChanged } from '@/features/tracker/company-reads'
import type { ReopenProcessInput } from '@/features/tracker/types'
import { create } from 'zustand'
import {
  assertTrackerAccountScope,
  getTrackerAccountScope,
  subscribeTrackerAccountScope,
} from '@/features/tracker/account-scope'
import { emptyTrackerPages } from './workflow-save/job-pages'
import { createTrackerPersistence } from './workflow-save'
import { createTrackerView } from './view'
import { createTrackerCompanies } from './companies'
import { createTrackerSubmissions } from './submissions'
import { createTrackerSelection } from './selection'
import type { TrackerStore } from './types'

let pendingDrawerOpenFrame: number | null = null

function cancelPendingDrawerOpen() {
  if (pendingDrawerOpenFrame === null) return

  cancelAnimationFrame(pendingDrawerOpenFrame)
  pendingDrawerOpenFrame = null
}

const useTrackerStore = create<TrackerStore>()((set, get) => {
  const persistence = createTrackerPersistence(get, set)

  function prepareCloseDrawer() {
    const pending = pendingDrawerOpenFrame !== null

    cancelPendingDrawerOpen()

    const id = get().selectedJob?.id

    if (id)
      get()
        .flushWorkflow(id)
        .catch(() => {})

    return pending
  }

  return {
    ...persistence,
    ...createTrackerCompanies(get, set),
    ...createTrackerSubmissions(get, set),
    correctJobStatus: (...args) => get().changeJobStatus(...args),
    reopenQueue: [],
    requestReopen: (jobId, target = 'interview', placement) =>
      new Promise<void>((resolve) => {
        const job = get().jobs.find((row) => row.id === jobId)

        if (
          !job ||
          (get().boardMoves.get(jobId)?.status ?? job.status) !== 'rejected' ||
          get().reopenQueue.some((request) => request.jobId === jobId)
        )
          return resolve()

        set((state) => ({
          reopenQueue: [
            ...state.reopenQueue,
            { jobId, target, placement, eventId: crypto.randomUUID(), resolve },
          ],
        }))
      }),
    finishReopen: () => {
      const current = get().reopenQueue[0]

      set((state) => ({ reopenQueue: state.reopenQueue.slice(1) }))
      current?.resolve()
    },
    submissionQueue: [],
    requestSubmission: (jobId) =>
      new Promise<void>((resolve) => {
        const job = get().jobs.find((row) => row.id === jobId)

        if (!job || job.user_id !== getTrackerAccountScope().userId)
          return resolve()
        if (get().submissionQueue.some((request) => request.jobId === jobId))
          return resolve()

        set((state) => ({
          submissionQueue: [
            ...state.submissionQueue,
            { id: crypto.randomUUID(), jobId, resolve },
          ],
        }))
      }),
    finishSubmission: () => {
      const current = get().submissionQueue[0]

      set((state) => ({
        submissionQueue: state.submissionQueue.slice(1),
      }))

      current?.resolve()
    },
    changeJobStatus: (id, target, fields = {}, placement) => {
      const job = get().jobs.find((row) => row.id === id)

      if (placement?.source === target)
        return persistence.changeJobStatus(id, target, fields, placement)

      if (
        (placement?.source ?? job?.status) === 'rejected' &&
        ['applied', 'assessment', 'screen', 'written', 'interview'].includes(
          target,
        )
      )
        return get().requestReopen(
          id,
          target === 'applied'
            ? 'interview'
            : (target as ReopenProcessInput['target']),
          target === 'applied' ? undefined : placement,
        )
      if (placement)
        return persistence.changeJobStatus(id, target, fields, placement)

      if (target === 'applied' && !job?.has_submission)
        return get().requestSubmission(id)

      return get()
        .ensureJobLoaded(id)
        .then(() => persistence.changeJobStatus(id, target, fields))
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
    filterStages: [],
    filterLocation: '',
    boardSort: 'manual',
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
    quickAdd: false,
    addDraft: null,
    referralSourceId: null,
    addInitialStatus: 'saved',

    // 共享状态操作
    ...createTrackerView(get, set, prepareCloseDrawer),
    setFocusedOnly: (value) =>
      set({ focusedOnly: value, boardTarget: null, selectedIds: new Set() }),
    toggleJobFocus: async (id, focused) => {
      const focusedAt = focused ? new Date().toISOString() : null

      await get().saveJobFields(id, () => {
        if (get().focusedOnly && !focused) {
          const selectedIds = new Set(get().selectedIds)

          selectedIds.delete(id)
          set({ selectedIds })
        }

        return { focused_at: focusedAt }
      })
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
          : {
              sortBy,
              sortDir:
                sortBy === 'followUp' || sortBy === 'company' ? 'asc' : 'desc',
            },
      ),
    toggleRejectedCollapsed: () =>
      set((state) => ({ rejectedCollapsed: !state.rejectedCollapsed })),
    ...createTrackerSelection(get, set),
    openJobDrawer: (job) => {
      const current = get().jobs.find(
        (row) =>
          row.id === job.id && row.user_id === getTrackerAccountScope().userId,
      )

      if (!current) return

      cancelPendingDrawerOpen()

      const previousId = get().selectedJob?.id

      if (previousId && previousId !== job.id)
        get()
          .flushWorkflow(previousId)
          .catch(() => {})

      const drawerWorkflowRead = get().ensureJobLoaded(job.id)

      drawerWorkflowRead.catch(() => {})

      set({
        selectedJob: current,
        drawerWorkflowRead,
        addDrawerOpen: false,
        quickAdd: false,
        referralSourceId: null,
      })

      if (get().drawerOpen) return

      // Base UI 需要先渲染一次关闭态的 Popup，下一帧切换 open 才能应用 starting-style。
      pendingDrawerOpenFrame = requestAnimationFrame(() => {
        pendingDrawerOpenFrame = null

        set((state) =>
          state.selectedJob?.id === job.id ? { drawerOpen: true } : {},
        )
      })
    },
    closeJobDrawer: () => {
      prepareCloseDrawer()
      set({ drawerOpen: false })
    },
    setAddDraft: (addDraft) => set({ addDraft }),
    openQuickAdd: (status) => {
      get().openAddDrawer(undefined, status)
      set({ quickAdd: true })
    },
    openAddDrawer: (sourceJob, status) =>
      set(({ addDraft }) => {
        const draft = sourceJob ? null : addDraft

        return {
          addDrawerOpen: true,
          quickAdd: false,
          addInitialStatus: status ?? draft?.status ?? 'saved',
          addDraft: draft && status ? { ...draft, status } : draft,
          referralSourceId:
            sourceJob?.id ?? draft?.referred_from_job_id ?? null,
        }
      }),
    closeAddDrawer: () =>
      set({
        addDrawerOpen: false,
        quickAdd: false,
        addInitialStatus: 'saved',
        referralSourceId: null,
      }),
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

// 即使页面已卸载，身份变化也必须同步终止旧队列；这里不发起网络请求。
subscribeTrackerAccountScope(() => {
  useTrackerStore.getState().reopenQueue.forEach((request) => request.resolve())

  useTrackerStore
    .getState()
    .submissionQueue.forEach((request) => request.resolve())

  cancelPendingDrawerOpen()
  useTrackerStore.getState().resetCompanyOptions()
  useTrackerStore.getState().resetPersistence()
  useTrackerStore.getState().resetJobPages()

  useTrackerStore.setState({
    ...emptyTrackerPages,
    accountScope: getTrackerAccountScope(),
    submissionQueue: [],
    submissionsByJob: {},
    submissionJdsById: {},
    submissionHistoriesById: {},
    submissionMaterialsByKey: {},
    reopenQueue: [],
    jobs: [],
    drawerWorkflowRead: null,
    selectedJob: null,
    selectedIds: new Set(),
    isSelectMode: false,
    drawerOpen: false,
    addDrawerOpen: false,
    quickAdd: false,
    addDraft: null,
    saveStates: {},
    loading: false,
    error: null,
    isInitialized: false,
    searchKeyword: '',
    filterStatus: null,
    filterStages: [],
    filterLocation: '',
    boardSort: 'manual',
    metricFilter: null,
    boardTarget: null,
    showArchived: false,
    filterCompanyId: null,
    focusedOnly: false,
    groupByCompany: false,
    referralSourceId: null,
    addInitialStatus: 'saved',
  })
})

export default useTrackerStore
