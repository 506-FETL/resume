import type { CommentAnchorDocumentNode } from '@/modules/review/contracts/anchors'
import { useResumeContext } from '@/modules/template/ui/runtime/context/resume-context'

export function useCommentProjectionNode(
  nodeKey: string,
): CommentAnchorDocumentNode | null {
  return useResumeContext().nodes.get(nodeKey) ?? null
}
