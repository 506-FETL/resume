import type { StoreApi } from 'zustand'
import { projectBoardJob } from '@/modules/tracker/domain/process/board-order'
import { filterTrackerJobs } from '@/modules/tracker/domain/process/filtering'
import type { TrackerStore } from './types'

type TrackerView = Pick<
  TrackerStore,
  | 'boardTarget'
  | 'applyJobFilters'
  | 'locateStage'
  | 'locateBoard'
  | 'setViewMode'
  | 'setFilterStatus'
  | 'setMetricFilter'
  | 'clearFilters'
>

export function createTrackerView(
  get: StoreApi<TrackerStore>['getState'],
  set: StoreApi<TrackerStore>['setState'],
  prepareCloseDrawer: () => boolean,
): TrackerView {
  return {
    boardTarget: null,
    // 重复点击同一项也能重新定位，不改变数据查询和批量选择。
    locateBoard: (metric) =>
      set({
        boardTarget: metric ? { metric } : null,
        metricFilter: null,
      }),
    locateStage: (status) => set({ boardTarget: { metric: null, status } }),
    applyJobFilters: (stages, company, location) =>
      set({
        filterStatus: stages.length === 1 ? stages[0] : null,
        metricFilter: null,
        filterStages: stages.length > 1 ? stages : [],
        filterCompanyId: company,
        filterLocation: location.trim(),
        boardTarget: null,
        selectedIds: new Set(),
      }),
    setViewMode: (viewMode) => {
      const state = get()

      if (state.viewMode === viewMode) return

      if (state.viewMode !== 'list' || viewMode !== 'board') {
        set({ viewMode, boardTarget: null })

        return
      }

      const opening = prepareCloseDrawer()

      const viewing =
        (state.drawerOpen || opening) &&
        !state.addDrawerOpen &&
        !state.isSelectMode &&
        state.selectedJob

      const latest = viewing
        ? (state.jobs.find((row) => row.id === viewing.id) ?? viewing)
        : null

      const current = latest ? projectBoardJob(latest, state.boardMoves) : null

      const targetStatus =
        current &&
        state.queryPeriod &&
        filterTrackerJobs(state.queryPeriod, [current], state).length > 0
          ? current.status
          : null

      set({
        viewMode: 'board',
        drawerOpen: false,
        boardTarget:
          targetStatus && !state.filterStatus
            ? { metric: null, status: targetStatus, silent: true }
            : null,
        ...(targetStatus ? { metricFilter: null } : {}),
        ...(targetStatus === 'rejected' ? { rejectedCollapsed: false } : {}),
      })
    },
    setFilterStatus: (status) =>
      set({
        filterStatus: status,
        filterStages: [],
        metricFilter: null,
        boardTarget: null,
        selectedIds: new Set(),
      }),
    setMetricFilter: (key) =>
      set((state) => ({
        metricFilter: state.metricFilter === key ? null : key,
        filterStatus: null,
        filterStages: [],
        boardTarget: null,
        selectedIds: new Set(),
      })),
    clearFilters: () =>
      set({
        filterStatus: null,
        filterStages: [],
        metricFilter: null,
        boardTarget: null,
        filterCompanyId: null,
        filterLocation: '',
        focusedOnly: false,
        selectedIds: new Set(),
      }),
  }
}
