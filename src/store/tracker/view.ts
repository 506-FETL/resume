import type { StoreApi } from 'zustand'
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
  set: StoreApi<TrackerStore>['setState'],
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
        filterStages: stages.length > 1 ? stages : [],
        filterCompanyId: company,
        filterLocation: location.trim(),
        boardTarget: null,
        selectedIds: new Set(),
      }),
    setViewMode: (viewMode) => set({ viewMode, boardTarget: null }),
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
