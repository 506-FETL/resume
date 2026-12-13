import type { ShareStoreState } from '../types'

export let shareReadGeneration = 0

export function clearShareReadRequests() {
  shareReadGeneration += 1
  dialogShareRequests.clear()
}

export const dialogShareRequests = new Map<
  string,
  Promise<ShareStoreState['shares']>
>()
