import type { StoreApi } from 'zustand'
import { projectBoardJob } from '@/features/tracker/board-order'
import { filterJobs } from '@/features/tracker/filtering'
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
        before.accountScope !== state.accountScope ||
        state.viewMode !== 'board' ||
        before.showArchived !== state.showArchived ||
        before.filterStatus !== state.filterStatus ||
        before.searchKeyword !== state.searchKeyword ||
        before.filterCompanyId !== state.filterCompanyId ||
        before.focusedOnly !== state.focusedOnly ||
        (state.filterStatus && state.filterStatus !== status)
      )
        return

      const rows = state.jobs.filter(
        (job) =>
          state.viewJobIds.has(job.id) &&
          (!state.filterCompanyId ||
            job.tracker_company_id === state.filterCompanyId),
      )

      const ids = filterJobs(
        rows.map((job) => projectBoardJob(job, state.boardMoves)),
        status,
        state.searchKeyword,
        state.showArchived,
        null,
        state.focusedOnly,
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
        before.accountScope !== state.accountScope ||
        before.showArchived !== state.showArchived ||
        before.filterStatus !== state.filterStatus ||
        before.metricFilter !== state.metricFilter ||
        before.searchKeyword !== state.searchKeyword ||
        before.filterCompanyId !== state.filterCompanyId ||
        before.focusedOnly !== state.focusedOnly
      )
        return

      set((state) => {
        const inRange = state.jobs.filter((job) => state.viewJobIds.has(job.id))

        const selectableJobs = filterJobs(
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
  }
}
