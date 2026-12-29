import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import { readJobContext } from '@/modules/tracker/flows/job-context'
import { buildCommentAnchorDocument } from '@/modules/review/domain/anchors/document.ts'
import { bindReleaseCreation } from '@/modules/share/application/create-release'
import {
  generateToken,
  insertShareRelease,
} from '@/modules/share/adapters/supabase/create-release'
import {
  getResumeSnapshotById,
  resolveResumeShareRelease,
  buildResumeShareSnapshotSource,
  readSavedSnapshot,
} from './source'

export const createResumeShareRelease = bindReleaseCreation({
  issueOperationId: () => crypto.randomUUID(),
  readJob: readJobContext,
  async freeze(resumeId, versionName) {
    const { snapshot, displayName } = await readSavedSnapshot(resumeId)
    const projectionReferenceDate = resumeReferenceDate(new Date())
    const source = await buildResumeShareSnapshotSource(snapshot, displayName)
    const anchor = buildCommentAnchorDocument(snapshot, projectionReferenceDate)

    return {
      ...source,
      freeze: { snapshot, versionName },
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
