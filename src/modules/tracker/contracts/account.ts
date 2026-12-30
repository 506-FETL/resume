export type TrackerRequestGuard = (userId: string | null) => void

export interface TrackerAccountScope {
  userId: string | null
}

export interface AccountGuard {
  getTrackerAccountScope(): TrackerAccountScope
  assertTrackerAccountScope(scope: TrackerAccountScope): void
  createTrackerAccountGuard(scope: TrackerAccountScope): TrackerRequestGuard
}
