import {
  mergeCommentPageRects,
  type CommentPageRect,
} from '@/modules/review/ui/anchors/geometry'

type RectBounds = Omit<CommentPageRect, 'pageIndex'>

export function rectanglesOverlap(left: RectBounds, right: RectBounds) {
  return (
    left.x < right.x + right.width &&
    right.x < left.x + left.width &&
    left.y < right.y + right.height &&
    right.y < left.y + left.height
  )
}

export function mergeHighlightVisualRects(
  rects: readonly (CommentPageRect & { threadId: string })[],
) {
  const labeled = rects.map(({ pageIndex, x, y, width, height, threadId }) => ({
    pageIndex,
    x,
    y,
    width,
    height,
    threadIds: [threadId],
  }))

  return mergeCommentPageRects(labeled, 0, (left, right) => {
    left.threadIds = [...new Set([...left.threadIds, ...right.threadIds])]
  }).map((rect) => ({
    ...rect,
    key: [rect.pageIndex, rect.x, rect.y, rect.width, rect.height]
      .map((value) => value.toFixed(2))
      .join(':'),
  }))
}
