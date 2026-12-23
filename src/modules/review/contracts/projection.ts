import { buildCommentAnchorDocument } from '../../../../supabase/functions/shared/resume-comment-core.ts'
import type { CommentAnchorDocumentNode } from './anchors'

export {
  normalizeCommentRichTextBlock,
  projectCommentRichTextBlocks,
} from '../../../../supabase/functions/shared/resume-comment-core.ts'

// 渲染方只定位正文节点，文档哈希和评论重定位由审阅流程处理。
export function projectCommentNodes(
  snapshot: unknown,
  referenceDate: string,
): ReadonlyMap<string, CommentAnchorDocumentNode> {
  const { document } = buildCommentAnchorDocument(snapshot, referenceDate)

  return new Map(document.nodes.map((node) => [node.nodeKey, node]))
}
