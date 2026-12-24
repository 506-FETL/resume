import type { StoreApi } from 'zustand'
import { projectBoardJob } from '@/modules/tracker/domain/process/board-order'
import { filterTrackerJobs } from '@/modules/tracker/domain/process/filtering'
import type { TrackerStore } from './types'

type Selection = Pick<
  TrackerStore,
  | 'enterSelectMode'
  | 'exitSelectMode'
  | 'toggleSelect'
  | 'selectAll'
  | 'selectBoardJobs'
  | 'selectColumn'
>

export function createTrackerSelection(
  get: StoreApi<TrackerStore>['getState'],
  set: StoreApi<TrackerStore>['setState'],
): Selection {
  return {
    selectBoardJobs: (ids, selected) =>
      set((state) => {
        const selectedIds = new Set(state.selectedIds)

        for (const id of ids) {
          if (selected) selectedIds.add(id)
          else selectedIds.delete(id)
        }

        return { selectedIds, isSelectMode: true }
      }),
    selectColumn: async (status) => {
      const before = get()

      await before.loadBoardColumn(status)

      const state = get()

      if (
        !state.queryPeriod ||
        before.queryPeriod !== state.queryPeriod ||
        before.accountScope !== state.accountScope ||
        (before.isSelectMode && !state.isSelectMode) ||
        state.viewMode !== 'board' ||
        before.metricFilter !== state.metricFilter ||
        before.showArchived !== state.showArchived ||
        before.filterStatus !== state.filterStatus ||
        before.filterStages !== state.filterStages ||
        before.filterLocation !== state.filterLocation ||
        before.searchKeyword !== state.searchKeyword ||
        before.filterCompanyId !== state.filterCompanyId ||
        before.focusedOnly !== state.focusedOnly ||
        (state.filterStatus && state.filterStatus !== status)
      )
        return

      const rows = state.jobs.filter((job) => state.viewJobIds.has(job.id))

      const ids = filterTrackerJobs(
        state.queryPeriod,
        rows.map((job) => projectBoardJob(job, state.boardMoves)),
        { ...state, filterStatus: status },
      ).map((job) => job.id)

      if (ids.length) state.selectBoardJobs(ids, true)
    },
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
        before.filterStages !== state.filterStages ||
        before.filterLocation !== state.filterLocation ||
        before.metricFilter !== state.metricFilter ||
        before.searchKeyword !== state.searchKeyword ||
        before.filterCompanyId !== state.filterCompanyId ||
        before.focusedOnly !== state.focusedOnly
      )
        return

      const period = state.queryPeriod

      set((state) => {
        const inRange = state.jobs.filter((job) => state.viewJobIds.has(job.id))

        const selectableJobs = filterTrackerJobs(
          period,
          state.viewMode === 'board'
            ? inRange.map((job) => projectBoardJob(job, state.boardMoves))
            : inRange,
          state,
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
  }
}
