import type { StoreApi } from 'zustand'
import type { TrackerStore } from './types'

type TrackerView = Pick<
  TrackerStore,
  | 'boardTarget'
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
    setViewMode: (viewMode) => set({ viewMode, boardTarget: null }),
    setFilterStatus: (status) =>
      set({
        filterStatus: status,
        metricFilter: null,
        boardTarget: null,
        selectedIds: new Set(),
      }),
    setMetricFilter: (key) =>
      set((state) => ({
        metricFilter: state.metricFilter === key ? null : key,
        filterStatus: null,
        boardTarget: null,
        selectedIds: new Set(),
      })),
    clearFilters: () =>
      set({
        filterStatus: null,
        metricFilter: null,
        boardTarget: null,
        filterCompanyId: null,
        focusedOnly: false,
        selectedIds: new Set(),
      }),
  }
}
