import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import { readJobContext } from '@/modules/tracker/flows/job-context'
import { readSessionUser as getCurrentUser } from '@/lib/transport/supabase/session'
import { buildCommentAnchorDocument } from '@/modules/review/domain/anchors/document.ts'
import { getResumeVersionForShare } from '@/modules/resume/adapters/history/queries/versions'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import { IncompleteShareCreation } from '@/modules/share/contracts/publication'
import {
  acknowledgeShareCreation,
  inspectShareCreation,
  generateToken,
  insertShareRelease,
} from '@/modules/share/adapters/supabase/create-release'
import {
  getResumeSnapshotById,
  resolveResumeShareRelease,
  buildResumeShareSnapshotSource,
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
  async projectFreeze(freeze) {
    const { snapshot, projectionReferenceDate } = freeze.command

    const source = await buildResumeShareSnapshotSource(
      snapshot,
      freeze.displayName,
    )

    const anchor = buildCommentAnchorDocument(snapshot, projectionReferenceDate)

    return {
      ...source,
      freeze,
      projectionReferenceDate,
      commentAnchorDocument: anchor.document,
      commentDocumentHash: anchor.documentHash,
    }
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
})
