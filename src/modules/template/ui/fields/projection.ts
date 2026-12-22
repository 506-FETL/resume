import type { CommentAnchorDocumentNode } from '@/modules/review/contracts/anchors'
import { useResumeContext } from '@/modules/template/ui/runtime/context/resume-context'

export function buildCommentNodeKey(
  sectionKey: string,
  entryId: string,
  fieldKey: string,
) {
  return `${sectionKey}/${entryId}/${fieldKey}`
}

export function useCommentProjectionNode(
  nodeKey: string,
): CommentAnchorDocumentNode | null {
  const { commentNodesByKey } = useResumeContext()

  return commentNodesByKey.get(nodeKey) ?? null
}
