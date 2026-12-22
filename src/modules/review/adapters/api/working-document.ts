import type { CommentAnchorDocument } from '../../contracts/anchors'
import { ResumeCommentClient, isResumeCommentClientError } from './client'

export async function syncOwnerWorkingDocument(
  resumeId: string,
  input: {
    anchorDocument: CommentAnchorDocument
    documentHash: string
    projectionReferenceDate: string
    expectedDocumentRevision: number
  },
) {
  const client = new ResumeCommentClient({ kind: 'owner', resumeId })

  try {
    await client.syncWorkingDocument(input)
  } catch (error) {
    // 过期修订交给调用方重新读取。权限和网络错误不可用重试掩盖。
    if (!isResumeCommentClientError(error) || error.code !== 'stale_document')
      throw error
  }
}
