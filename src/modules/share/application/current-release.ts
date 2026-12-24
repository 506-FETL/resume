import type { CommentAnchorDocumentResult } from '@/modules/review/contracts/anchors'
import type {
  CurrentResumeShareSnapshotProvider,
  ResolvedResumeShareRelease,
  ResumeShareSnapshotSource,
} from '../contracts/share.types'

type Snapshot = ResumeShareSnapshotSource['snapshot']

interface WorkingVersion {
  versionId: number
  documentRevision: number
  projectionReferenceDate: string
  snapshot: Snapshot
}

interface CurrentReleasePorts {
  readVersion(resumeId: string): Promise<WorkingVersion>
  project(
    snapshot: Snapshot,
    referenceDate: string,
  ): CommentAnchorDocumentResult
  sync(
    resumeId: string,
    input: {
      anchorDocument: CommentAnchorDocumentResult['document']
      documentHash: string
      projectionReferenceDate: string
      expectedDocumentRevision: number
    },
  ): Promise<void>
}

export function bindCurrentRelease(ports: CurrentReleasePorts) {
  return async (
    resumeId: string,
    getCurrentSource: CurrentResumeShareSnapshotProvider,
    assertCurrent?: () => void,
  ): Promise<ResolvedResumeShareRelease> => {
    // 当前外观来自保存后的快照。评论正文哈希不包含模板、配色或字体。
    assertCurrent?.()

    const source = await getCurrentSource(resumeId)

    for (let attempt = 0; attempt < 3; attempt++) {
      assertCurrent?.()

      const { versionId, documentRevision, projectionReferenceDate, snapshot } =
        await ports.readVersion(resumeId)

      assertCurrent?.()

      const anchor = ports.project(source.snapshot, projectionReferenceDate)
      const version = ports.project(snapshot, projectionReferenceDate)

      if (anchor.documentHash === version.documentHash) {
        return {
          ...source,
          source: { kind: 'current' },
          versionId,
          documentRevision,
          projectionReferenceDate,
          commentAnchorDocument: anchor.document,
          commentDocumentHash: anchor.documentHash,
        }
      }

      if (attempt === 2) break

      // 列表和管理页可能没有编辑器监听者。只对同一份保存结果补同步。
      await ports.sync(resumeId, {
        anchorDocument: anchor.document,
        documentHash: anchor.documentHash,
        projectionReferenceDate,
        expectedDocumentRevision: documentRevision,
      })
    }

    throw new Error('简历内容正在变化，请保存完成后重新发布分享')
  }
}
