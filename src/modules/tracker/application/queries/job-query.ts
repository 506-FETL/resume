import type { TrackerFilters } from '../../contracts/reads'
import type { PersistenceState } from '../workflow/types'
import type { ViewMode } from '@/modules/tracker/contracts/jobs'

export const jobDetailKey = (owner: string | null, id: string) =>
  ['tracker-detail', owner, id] as const

export function trackerBase(state: PersistenceState) {
  const base: TrackerFilters = {}
  const keyword = state.searchKeyword.trim().toLowerCase()

  if (keyword) base.keyword = keyword
  if (state.filterCompany) base.companyId = state.filterCompany.id
  if (state.focusedOnly) base.focused = true

  return base
}

export function trackerQuery(state: PersistenceState, view: ViewMode) {
  const base = trackerBase(state)
  const filters: TrackerFilters = { ...base }

  if (state.filterStatus) filters.status = state.filterStatus
  if (view === 'list' && state.metricFilter) filters.metric = state.metricFilter
  if (
    view === 'list' &&
    state.sortBy !== 'company' &&
    (state.sortDir !== 'desc' || state.sortBy !== 'updated')
  ) {
    filters.sortBy = state.sortBy
    filters.sortDir = state.sortDir
  }

  const localOrder =
    view === 'list' && (state.groupByCompany || state.sortBy === 'company')

  return {
    base,
    filters,
    localOrder,
    key: JSON.stringify(filters),
  }
}
