import {
  getOfflineResumeSummaries,
  getOfflineResumeById,
  getOfflineResumeProjection,
  isOfflineResumeId,
} from '@/modules/resume/adapters/indexeddb/queries'
import { getResumeSummaries } from '@/modules/library/adapters/supabase/summaries'
import { getResumeById } from '@/modules/resume/adapters/supabase/get-by-id'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'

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
  getOfflineResumeProjection,
  getResumeById,
  isOfflineResumeId,
})

export const { updateAccessibleResumeMeta, deleteAccessibleResume } =
  createLibraryCommands({
    isOffline: isOfflineResumeId,
    checkLocal: (id) => getOfflineResumeProjection(id, ['resume_id']),
    checkCloud: (id) => getResumeById(id, 'resume_id'),
    updateLocal: async (id, patch) =>
      (
        await import('@/modules/resume/adapters/indexeddb/mutations')
      ).updateOfflineResumeMeta(id, patch),
    updateCloud: async (id, patch) =>
      (
        await import('@/modules/resume/adapters/supabase/config')
      ).updateResumeLibraryMeta(id, patch),
    removeLocal: async (id) =>
      (
        await import('@/modules/resume/adapters/indexeddb/mutations')
      ).deleteOfflineResume(id),
    removeCloud: async (id) =>
      (await import('@/modules/resume/adapters/supabase/form')).deleteResume(
        id,
        'resume_id',
      ),
  })
