import { readJobContext } from '@/flows/tracker/job-context'
import { getCurrentUser } from '@/modules/identity/adapters/supabase'
import { createResumeHistoryVersion } from '@/modules/resume/adapters/history/queries'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import { insertShareRelease } from '@/modules/share/adapters/supabase/create-release'
import {
  deleteResumeShare,
  updateResumeShareSettings,
} from '@/modules/share/adapters/supabase/owner-actions'
import { getResumeShareRecord } from '@/modules/share/adapters/supabase/records'
import { readSavedSnapshot, resolveHistoryResumeShareRelease } from './source'

export const createResumeShareRelease = bindReleaseCreation({
  currentUser: getCurrentUser,
  readJob: readJobContext,
  async freezeSaved(resumeId, versionName, companyId) {
    const { snapshot, displayName } = await readSavedSnapshot(resumeId)

    const version = await createResumeHistoryVersion({
      resume_id: resumeId,
      version_name: versionName,
      company_id: companyId,
      snapshot,
    })

    return resolveHistoryResumeShareRelease(version.id, version, displayName)
  },
  insert: insertShareRelease,
  activate: updateResumeShareSettings,
  read: getResumeShareRecord,
  remove: deleteResumeShare,
})
