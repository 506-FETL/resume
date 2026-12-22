import type { ShareStoreState } from '../types'
import { matchesManagementPage } from '@/modules/share/domain/status'

export function addPending(ids: string[], shareId: string) {
  return ids.includes(shareId) ? ids : [...ids, shareId]
}

export function removePending(ids: string[], shareId: string) {
  return ids.filter((id) => id !== shareId)
}

export function mapShareLists(
  state: ShareStoreState,
  now: number,
  updater: (
    share: ShareStoreState['pageShares'][number],
  ) => ShareStoreState['pageShares'][number],
) {
  return {
    pageShares: state.pageShares
      .map(updater)
      .filter((record) => matchesManagementPage(state, record, now)),
    shares: state.shares.map(updater),
  }
}
