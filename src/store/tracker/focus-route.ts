import useTrackerStore from './state'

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
    !state.filterStages.length &&
    !state.filterLocation &&
    !state.selectedIds.size
  )
    return

  useTrackerStore.setState({
    showArchived: false,
    filterCompanyId: null,
    filterStatus: null,
    filterStages: [],
    filterLocation: '',
    metricFilter: null,
    boardTarget: null,
    searchKeyword: '',
    selectedIds: new Set(),
    focusedOnly: true,
  })
}
