import type {
  CommentAnchor,
  CommentAnchorDocumentNode,
  RelocationResult,
} from '../../contracts/anchors.ts'
import { relocateResumeCommentAnchor } from '../../../../../supabase/functions/shared/resume-comment-core.ts'

export function relocateAnchor(
  anchor: CommentAnchor,
  nextNode: CommentAnchorDocumentNode | null | undefined,
  nextDocumentHash?: string,
): RelocationResult {
  return relocateResumeCommentAnchor(anchor, nextNode, nextDocumentHash)
}
