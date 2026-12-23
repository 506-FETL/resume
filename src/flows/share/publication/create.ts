import { readJobContext } from '@/flows/tracker/job-context'
import { getCurrentUser } from '@/composition/identity/session'
import { createResumeHistoryVersion } from '@/composition/resume/history/commands'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import { generateToken, insertShareRelease } from '@/composition/share/creation'
import {
  deleteResumeShare,
  updateResumeShareSettings,
} from '@/composition/share/owner-actions'
import {
  getResumeShareRecord,
  listResumeShares,
} from '@/composition/share/management'
import {
  historySource,
  readSavedSnapshot,
  resolveHistoryResumeShareRelease,
} from './source'

export const createResumeShareRelease = bindReleaseCreation({
  currentUser: getCurrentUser,
  readJob: readJobContext,
  async freezeSaved(
    resumeId,
    versionName,
    companyId,
    { assertCurrent, onFrozen },
  ) {
    const { snapshot, displayName } = await readSavedSnapshot(resumeId)

    assertCurrent()

    const version = await createResumeHistoryVersion(
      {
        resume_id: resumeId,
        version_name: versionName,
        company_id: companyId,
        snapshot,
      },
      assertCurrent,
    )

    onFrozen(historySource(version.id, version))

    return resolveHistoryResumeShareRelease(version.id, version, displayName)
  },
  issueToken: generateToken,
  async findByToken(resumeId, token) {
    const records = await listResumeShares(resumeId)

    return records.find((record) => record.token === token)
  },
  insert: insertShareRelease,
  activate: updateResumeShareSettings,
  read: getResumeShareRecord,
  remove: deleteResumeShare,
})
