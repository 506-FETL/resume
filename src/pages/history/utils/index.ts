export { sanitizeDeep } from '@/modules/resume/domain/history/build-snapshot'

export { normalizeTags } from '@/modules/resume/domain/history/build-snapshot'

export { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'

export { normalizeHistoryVersionListItem } from './versions'

export { normalizeHistoryVersion } from './versions'

export { buildHistoryResumeOption, buildCurrentResume } from './versions'

export { getVersionTitle } from './versions'

export { getVersionSubtitle } from './versions'

export { createMetadataDraft } from './metadata'

export { applyMetadataDraftPatch } from './metadata'

export { toVersionMutationPayload } from './metadata'

export { isMetadataDraftDirty } from './metadata'

export { groupVersionsByDay } from './versions'

export { trimToNull } from './metadata'

export { getDateGroupLabel } from './versions'

export { getCurrentSyncState } from './versions'

export { getOrderedSections } from '@/modules/resume/domain/history/build-snapshot'

export {
  sortObjectKeys,
  stableSerialize,
} from '@/modules/resume/domain/history/snapshot'

export { areSnapshotsEqual } from '@/modules/resume/domain/history/build-snapshot'
