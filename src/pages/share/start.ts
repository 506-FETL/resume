import type {
  ShareManagementCounts,
  ShareManagementPage,
} from '@/modules/share/contracts/management'
import type { ShareStoreState } from '@/modules/share/store'

export function getShareStart(
  state: Pick<
    ShareStoreState,
    | 'pageNumber'
    | 'pageKeyword'
    | 'searchKeyword'
    | 'resumeFilters'
    | 'statusFilter'
  > & {
    pageShares: ShareManagementPage['shares']
    pageStats: ShareManagementCounts | null
    pageLoaded: boolean
    pageError: string | null
    statsError: string | null
  },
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
