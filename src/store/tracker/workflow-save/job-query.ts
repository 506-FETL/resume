import type { TrackerFilters } from '@/lib/supabase/resume/company/tracker-pages'
import type { PersistenceState } from './types'
import type { ViewMode } from '@/features/tracker/types'

function trackerBase(state: PersistenceState) {
  const base: TrackerFilters = {}
  const keyword = state.searchKeyword.trim().toLowerCase()

  if (keyword) base.keyword = keyword
  if (state.filterCompanyId) base.companyId = state.filterCompanyId
  if (state.focusedOnly) base.focused = true

  return base
}

export function trackerBaseKey(state: PersistenceState) {
  return JSON.stringify(trackerBase(state))
}

export function trackerQuery(state: PersistenceState, view: ViewMode) {
  const base = trackerBase(state)
  const filters: TrackerFilters = { ...base }

  const localFilters = Boolean(
    state.filterStages.length || state.filterLocation,
  )

  // 多阶段与地点没有对应的远程游标。只在主动应用时补齐当前搜索范围的摘要。
  if (!localFilters && state.filterStatus) filters.status = state.filterStatus
  if (!localFilters && state.metricFilter) filters.metric = state.metricFilter
  if (
    view === 'list' &&
    state.sortBy !== 'company' &&
    state.sortBy !== 'focused' &&
    state.sortBy !== 'followUp' &&
    (state.sortDir !== 'desc' || state.sortBy !== 'updated')
  ) {
    filters.sortBy = state.sortBy
    filters.sortDir = state.sortDir
  }

  const localOrder =
    localFilters ||
    (view === 'board'
      ? state.boardSort !== 'manual'
      : state.groupByCompany ||
        ['company', 'followUp', 'focused'].includes(state.sortBy))

  return {
    base,
    filters,
    localOrder,
    key: JSON.stringify(filters),
    baseKey: JSON.stringify(base),
  }
}
