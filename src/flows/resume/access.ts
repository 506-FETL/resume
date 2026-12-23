import { readCloudResume } from '@/composition/library/cloud-documents'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getOfflineResumeSummaries } from '@/composition/resume/catalog/local-library'
import { getOfflineResumeById } from '@/composition/library/local-documents'
import {
  checkOfflineResume,
  readOfflineResumeMetadata,
  readOfflineVariantMetadata,
  readOfflineResumeSection,
} from '@/composition/resume/offline/local-documents'
import { getResumeSummaries } from '@/composition/resume/catalog/summaries'
import {
  readCloudResumeMetadata,
  readCloudVariantMetadata,
  readCloudResumeSection,
} from '@/composition/resume/content/cloud-reads'
import { getCurrentUser } from '@/composition/identity/session'

import { createLibraryQueries } from '@/modules/library/application/access'
import { createLibraryCommands } from '@/modules/library/application/commands'

export type {
  AccessibleResumeListItem,
  AccessibleResumeRecord,
  ResumeStorage,
} from '@/modules/library/application/access'

export const {
  listAccessibleResumes,
  getAccessibleResumeById,
  getAccessibleResumeMetadata,
  getAccessibleResumeDerivedMetadata,
  getAccessibleResumeSection,
} = createLibraryQueries({
  getCurrentUser,
  getResumeSummaries,
  getOfflineResumeById,
  getOfflineResumeSummaries,
  readCloudResume,
  offline: {
    metadata: readOfflineResumeMetadata,
    variant: readOfflineVariantMetadata,
    section: readOfflineResumeSection,
  },
  cloud: {
    metadata: readCloudResumeMetadata,
    variant: readCloudVariantMetadata,
    section: readCloudResumeSection,
  },
  isOfflineResumeId,
})

export const { updateAccessibleResumeMeta } = createLibraryCommands({
  isOffline: isOfflineResumeId,
  checkLocal: checkOfflineResume,
  updateLocal: async (id, patch, original) =>
    (
      await import('@/composition/resume/offline/local-changes')
    ).updateOfflineResumeMeta(id, patch, original),
  updateCloud: async (id, patch, original) =>
    (
      await import('@/composition/resume/catalog/library-events')
    ).updateResumeLibraryMeta(id, patch, original),
})
