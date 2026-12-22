import type { ShareStoreState } from '../types'

export function createShareRequests() {
  const dialogs = new Map<string, Promise<ShareStoreState['shares']>>()
  let generation = 0

  return {
    dialogs,
    get generation() {
      return generation
    },
    clear() {
      generation += 1
      dialogs.clear()
    },
  }
}

export type ShareRequests = ReturnType<typeof createShareRequests>
