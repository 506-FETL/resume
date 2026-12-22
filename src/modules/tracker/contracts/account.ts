export interface TrackerAccountScope {
  userId: string | null
  generation: number
}

export interface AccountGuard {
  getTrackerAccountScope(): TrackerAccountScope
  assertTrackerAccountScope(scope: TrackerAccountScope): void
  createTrackerAccountGuard(
    scope: TrackerAccountScope,
  ): (userId: string | null) => void
}
