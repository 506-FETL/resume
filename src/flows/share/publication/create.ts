import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import { readJobContext } from '@/flows/tracker/job-context'
import { getCurrentUser } from '@/composition/identity/session'
import { freezeShareVersion } from '@/composition/resume/history/commands'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import { getResumeVersionForShare } from '@/composition/resume/history/versions'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import {
  acknowledgeShareCreation,
  inspectShareCreation,
  generateToken,
  insertShareRelease,
} from '@/composition/share/creation'
import {
  cancelPendingShare,
  updateResumeShareSettings,
} from '@/composition/share/owner-actions'
import { getResumeShareRecord } from '@/composition/share/management'
import {
  getResumeSnapshotById,
  resolveResumeShareRelease,
  historySource,
  readSavedSnapshot,
  resolveHistoryResumeShareRelease,
} from './source'

export const createResumeShareRelease = bindReleaseCreation({
  currentUser: getCurrentUser,
  inspect: inspectShareCreation,
  acknowledge: acknowledgeShareCreation,
  issueOperationId: () => crypto.randomUUID(),
  async recoverFrozen(target, { frozen, displayName }) {
    const version = await getResumeVersionForShare(
      target.resumeId,
      frozen.versionId,
    )

    if (
      version.resume_id !== target.resumeId ||
      version.status !== 'frozen' ||
      version.version_no !== frozen.versionNo ||
      Date.parse(version.created_at) !== Date.parse(frozen.versionCreatedAt)
    )
      throw new IncompleteShareCreation('freeze-unavailable')

    return resolveHistoryResumeShareRelease(
      frozen.versionId,
      version,
      displayName ?? null,
    )
  },
  readJob: readJobContext,
  async prepareFreeze(resumeId, versionName, companyId) {
    const { snapshot, displayName } = await readSavedSnapshot(resumeId)

    return {
      displayName,
      command: {
        operationId: crypto.randomUUID(),
        resumeId,
        versionName,
        companyId,
        snapshot,
        projectionReferenceDate: resumeReferenceDate(new Date()),
      },
    }
  },
  async freezeSaved(
    { command, displayName, replaceOperationId },
    { assertCurrent, onFrozen },
  ) {
    const version = await freezeShareVersion(command, assertCurrent, {
      displayName,
      replaceOperationId,
    })

    onFrozen(historySource(version.id, version))

    return resolveHistoryResumeShareRelease(version.id, version, displayName)
  },
  issueToken: generateToken,
  resolveSource(
    resumeId,
    { selection, displayName, getCurrentSource },
    assertCurrent,
  ) {
    return resolveResumeShareRelease({
      resumeId,
      selection,
      displayName,
      getCurrentSource: getCurrentSource ?? getResumeSnapshotById,
      assertCurrent,
    })
  },
  insert: insertShareRelease,
  activate: updateResumeShareSettings,
  read: getResumeShareRecord,
  cancelPending: cancelPendingShare,
})
