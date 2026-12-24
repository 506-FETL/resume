export {
  normalizeHistoryVersionListItem,
  normalizeHistoryVersion,
  getVersionTitle,
  getCurrentSyncState,
} from './versions'

export {
  createMetadataDraft,
  applyMetadataDraftPatch,
  toVersionMutationPayload,
  isMetadataDraftDirty,
} from './metadata'

export { getOrderedSections } from '@/modules/resume/domain/history/build-snapshot'
