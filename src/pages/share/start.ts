import type { ShareStoreState } from '@/store/share/types'

export function getShareStart(
  state: Pick<
    ShareStoreState,
    | 'pageShares'
    | 'pageStats'
    | 'pageLoaded'
    | 'pageNumber'
    | 'statsError'
    | 'pageError'
    | 'pageKeyword'
    | 'searchKeyword'
    | 'resumeFilters'
    | 'statusFilter'
  >,
) {
  if (
    !state.pageLoaded ||
    state.pageError ||
    state.statsError ||
    state.pageNumber !== 1 ||
    state.pageShares.length ||
    state.pageStats?.overview.total !== 0 ||
    state.pageKeyword ||
    state.searchKeyword ||
    state.resumeFilters.length ||
    state.statusFilter !== 'all'
  )
    return null

  return state.pageStats.hasResumes ? 'create' : 'resume'
}
