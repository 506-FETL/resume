import { readCloudResume } from '@/modules/resume/library/adapters/cloud-documents'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { getOfflineResumeSummaries } from '@/modules/resume/adapters/indexeddb/summaries'
import {
  checkOfflineResume,
  readOfflineResumeMetadata,
  readOfflineVariantMetadata,
  readOfflineResumeSection,
} from '@/modules/resume/adapters/indexeddb/queries'
import { getOfflineResumeById } from '@/modules/resume/library/adapters/local-documents'
import { getResumeSummaries } from '@/modules/resume/adapters/supabase/catalog/summaries'
import {
  readCloudResumeMetadata,
  readCloudVariantMetadata,
  readCloudResumeSection,
} from '@/modules/resume/adapters/supabase/cloud-reads'
import { accountIdentity } from '@/modules/identity/store/account'

import { createLibraryQueries } from '@/modules/resume/library/application/access'
import { createLibraryCommands } from '@/modules/resume/library/application/commands'

export type {
  AccessibleResumeListItem,
  AccessibleResumeRecord,
  ResumeStorage,
} from '@/modules/resume/library/application/access'

export const {
  listAccessibleResumes,
  getAccessibleResumeById,
  getAccessibleResumeMetadata,
  getAccessibleResumeDerivedMetadata,
  getAccessibleResumeSection,
} = createLibraryQueries({
  signedIn: () => !!accountIdentity.getState().userId,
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
      await import('@/modules/resume/adapters/indexeddb/mutations')
    ).updateOfflineResumeMeta(id, patch, original),
  updateCloud: async (id, patch, original) =>
    (
      await import('@/modules/resume/adapters/supabase/library-events')
    ).updateResumeLibraryMeta(id, patch, original),
})
