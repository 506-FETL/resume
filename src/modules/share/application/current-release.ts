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
  ): Promise<
    | {
        versionId: number
        documentRevision: number
        documentHash: string
      }
    | undefined
  >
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

    async function read() {
      const version = await ports.readVersion(resumeId)
      const date = version.projectionReferenceDate
      const anchor = ports.project(source.snapshot, date)
      const saved = ports.project(version.snapshot, date)

      return {
        matches: saved.documentHash === anchor.documentHash,
        release: {
          ...source,
          source: { kind: 'current' as const },
          versionId: version.versionId,
          documentRevision: version.documentRevision,
          projectionReferenceDate: date,
          commentAnchorDocument: anchor.document,
          commentDocumentHash: anchor.documentHash,
        },
      }
    }

    const { matches, release } = await read()

    if (matches) return release

    assertCurrent?.()

    const receipt = await ports.sync(resumeId, {
      anchorDocument: release.commentAnchorDocument,
      documentHash: release.commentDocumentHash,
      projectionReferenceDate: release.projectionReferenceDate,
      expectedDocumentRevision: release.documentRevision,
    })

    if (!receipt) {
      // 编辑器可能已同步了同一份正文。冲突时只读一次，不用旧正文反复补写。
      const latest = await read()

      if (latest.matches) return latest.release
    } else if (
      receipt.versionId === release.versionId &&
      receipt.documentHash === release.commentDocumentHash &&
      Number.isSafeInteger(receipt.documentRevision) &&
      receipt.documentRevision > 0
    ) {
      return { ...release, documentRevision: receipt.documentRevision }
    }

    throw new Error('简历内容正在变化，请保存完成后重新发布分享')
  }
}
