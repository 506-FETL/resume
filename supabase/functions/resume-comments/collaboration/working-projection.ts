import { buildCommentAnchorDocument } from '../../shared/resume-comment-core.ts'
import { CommentApiError } from '../../shared/review/resume-comment-schema.ts'

// 客户端锚点只用于核对意图，重定位和提交都使用同一份已保存正文。
export function confirmedWorkingProjection(
  snapshot: unknown,
  referenceDate: string,
  requestedDate: string,
  requestedHash: string,
) {
  const { document, documentHash } = buildCommentAnchorDocument(
    snapshot,
    referenceDate,
  )

  if (requestedDate !== referenceDate || requestedHash !== documentHash)
    throw new CommentApiError(
      'stale_document',
      '简历内容已变化，请刷新后再同步评论。',
      409,
    )

  return document
}
