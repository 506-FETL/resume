import {
  COMMENT_HIDDEN_PAGE_SELECTOR,
  COMMENT_MEASUREMENT_SOURCE_SELECTOR,
} from './const.ts'

const COMMENT_PAGE_SELECTOR = '[data-resume-page-index]'
const COMMENT_PAGE_VIEWPORT_SELECTOR = '[data-resume-page-viewport]'
const TEXT_NODE = 3
const MIN_RECT_SIZE = 0.5

export interface CommentPageRect {
  pageIndex: number
  x: number
  y: number
  width: number
  height: number
}

interface RectLike {
  left: number
  top: number
  right: number
  bottom: number
}

function toElement(node: Node): Element | null {
  return node.nodeType === Node.ELEMENT_NODE
    ? (node as Element)
    : node.parentElement
}

function collectTextNodes(root: Node, document: Document): Text[] {
  if (root.nodeType === TEXT_NODE) return [root as Text]

  const walker = document.createTreeWalker(
    root,
    document.defaultView?.NodeFilter.SHOW_TEXT ?? 4,
  )

  const nodes: Text[] = []
  let current = walker.nextNode()

  while (current) {
    nodes.push(current as Text)
    current = walker.nextNode()
  }

  return nodes
}

/**
 * Chromium may include both inline text rects and block container rects when a
 * selection crosses paragraphs or list items. Restricting every measured range
 * to a single text node prevents those block-level rects at the source.
 */
export function collectTextRangeClientRects(range: Range): DOMRect[] {
  const document = range.startContainer.ownerDocument

  if (!document) return []

  return collectTextNodes(range.commonAncestorContainer, document).flatMap(
    (textNode) => {
      if (textNode.data.length === 0 || !range.intersectsNode(textNode))
        return []

      const startOffset =
        textNode === range.startContainer ? range.startOffset : 0

      const endOffset =
        textNode === range.endContainer ? range.endOffset : textNode.data.length

      if (endOffset <= startOffset) return []

      const textRange = document.createRange()

      textRange.setStart(textNode, startOffset)
      textRange.setEnd(textNode, endOffset)

      return Array.from(textRange.getClientRects())
    },
  )
}

function intersectRects(left: RectLike, right: RectLike): RectLike | null {
  const intersection = {
    left: Math.max(left.left, right.left),
    top: Math.max(left.top, right.top),
    right: Math.min(left.right, right.right),
    bottom: Math.min(left.bottom, right.bottom),
  }

  return intersection.right - intersection.left >= MIN_RECT_SIZE &&
    intersection.bottom - intersection.top >= MIN_RECT_SIZE
    ? intersection
    : null
}

function readPageScale(page: HTMLElement, pageRect: DOMRect): number {
  const measuredScale =
    page.offsetWidth > 0 ? pageRect.width / page.offsetWidth : 0

  if (Number.isFinite(measuredScale) && measuredScale > 0) {
    return measuredScale
  }

  const scaleRoot = page.closest<HTMLElement>('[data-resume-scale]')
  const declaredScale = Number(scaleRoot?.dataset.resumeScale)

  return Number.isFinite(declaredScale) && declaredScale > 0 ? declaredScale : 1
}

function sameLine(a: CommentPageRect, b: CommentPageRect) {
  const overlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)

  return (
    a.pageIndex === b.pageIndex && overlap >= Math.max(a.height, b.height) * 0.6
  )
}

// 行内的字号和基线可能不同，先分行再按水平位置合并，避免把两列之间的空隙标为选区。
export function mergeCommentPageRects<T extends CommentPageRect>(
  rects: readonly T[],
  gap = 2,
  mergeLabels?: (previous: T, current: T) => void,
): T[] {
  const lines: T[][] = []

  const ordered = [...rects].sort(
    (a, b) => a.pageIndex - b.pageIndex || a.y - b.y,
  )

  for (const rect of ordered) {
    const line = lines.at(-1)

    if (line && sameLine(line[0], rect)) line.push(rect)
    else lines.push([rect])
  }

  return lines.flatMap((line) => {
    const result: T[] = []

    for (const rect of line.sort((a, b) => a.x - b.x)) {
      const last = result.at(-1)

      if (!last || rect.x > last.x + last.width + gap) {
        result.push({ ...rect })
        continue
      }

      const bottom = Math.max(last.y + last.height, rect.y + rect.height)

      last.width = Math.max(last.width, rect.x + rect.width - last.x)
      last.y = Math.min(last.y, rect.y)
      last.height = bottom - last.y
      mergeLabels?.(last, rect)
    }

    return result
  })
}

export function rangeToVisiblePageRects(range: Range): CommentPageRect[] {
  if (range.collapsed) {
    return []
  }

  const startElement = toElement(range.startContainer)
  const endElement = toElement(range.endContainer)

  const startPage =
    startElement?.closest<HTMLElement>(COMMENT_PAGE_SELECTOR) ?? null

  const endPage =
    endElement?.closest<HTMLElement>(COMMENT_PAGE_SELECTOR) ?? null

  if (
    !startPage ||
    startPage !== endPage ||
    startPage.closest(COMMENT_MEASUREMENT_SOURCE_SELECTOR) ||
    startPage.closest(COMMENT_HIDDEN_PAGE_SELECTOR)
  ) {
    return []
  }

  const pageIndex = Number(startPage.dataset.resumePageIndex)

  const viewport = startPage.querySelector<HTMLElement>(
    COMMENT_PAGE_VIEWPORT_SELECTOR,
  )

  if (!Number.isInteger(pageIndex) || pageIndex < 0 || !viewport) {
    return []
  }

  const pageRect = startPage.getBoundingClientRect()
  const viewportRect = viewport.getBoundingClientRect()
  const scale = readPageScale(startPage, pageRect)

  const rects = collectTextRangeClientRects(range).flatMap<CommentPageRect>(
    (rect) => {
      const clipped = intersectRects(rect, viewportRect)

      if (!clipped) {
        return []
      }

      return [
        {
          pageIndex,
          x: (clipped.left - pageRect.left) / scale,
          y: (clipped.top - pageRect.top) / scale,
          width: (clipped.right - clipped.left) / scale,
          height: (clipped.bottom - clipped.top) / scale,
        },
      ]
    },
  )

  return mergeCommentPageRects(rects)
}
