import type { TrackerStore } from './types'

export function getAddDraft(
  state: TrackerStore,
  sourceId = state.referralSourceId,
) {
  return sourceId ? (state.referralDrafts[sourceId] ?? null) : state.addDraft
}
