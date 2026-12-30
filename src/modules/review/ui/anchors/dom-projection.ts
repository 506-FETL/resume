import {
  commentGraphemeBoundaries,
  splitCommentGraphemes,
} from '../../domain/anchors/graphemes.ts'
import { normalizeCommentRichTextBlock } from '../../domain/anchors/projection.ts'

export interface CommentDomPoint {
  container: Node
  offset: number
}

export interface CommentDomBlockProjection {
  element: HTMLElement
  ordinal: number
  pointAt: (
    targetOffset: number,
    affinity: 'start' | 'end',
  ) => CommentDomPoint | null
  text: string
  startGraphemeOffset: number
  endGraphemeOffset: number
}

export interface CommentDomNodeProjection {
  text: string
  blocks: CommentDomBlockProjection[]
}

const EMPTY_COMMENT_DOM_PROJECTION: CommentDomNodeProjection = {
  text: '',
  blocks: [],
}

const COMMENT_POINT_MARKERS = ['\uE000', '\uE001', '\u{F0000}'] as const

function serializeCommentDom(node: Node): string {
  if (node.nodeType === node.TEXT_NODE) {
    return node.nodeValue ?? ''
  }
  if (
    node.nodeType === node.ELEMENT_NODE &&
    (node as Element).tagName === 'BR'
  ) {
    return '\n'
  }

  return Array.from(node.childNodes).map(serializeCommentDom).join('')
}

function serializedCommentDomAroundPoint(
  block: HTMLElement,
  container: Node,
  offset: number,
) {
  const before = block.ownerDocument.createRange()

  before.selectNodeContents(block)
  before.setEnd(container, offset)

  const after = block.ownerDocument.createRange()

  after.selectNodeContents(block)
  after.setStart(container, offset)

  return {
    before: serializeCommentDom(before.cloneContents()),
    after: serializeCommentDom(after.cloneContents()),
  }
}

function countCommonPrefixGraphemes(left: string, right: string) {
  const leftGraphemes = splitCommentGraphemes(left)
  const rightGraphemes = splitCommentGraphemes(right)
  const length = Math.min(leftGraphemes.length, rightGraphemes.length)
  let index = 0

  while (index < length && leftGraphemes[index] === rightGraphemes[index]) {
    index += 1
  }

  return index
}

export function commentDomPointToGraphemeOffset(
  block: HTMLElement,
  container: Node,
  offset: number,
) {
  const { before, after } = serializedCommentDomAroundPoint(
    block,
    container,
    offset,
  )

  return projectedOffset(before, after)
}

function projectedOffset(before: string, after: string) {
  const marker = COMMENT_POINT_MARKERS.find(
    (value) => !before.includes(value) && !after.includes(value),
  )

  if (!marker) {
    return null
  }

  const markedText = normalizeCommentRichTextBlock(`${before}${marker}${after}`)
  const markerIndex = markedText.indexOf(marker)

  if (markerIndex < 0) {
    return null
  }

  const normalizedBlock = normalizeCommentRichTextBlock(`${before}${after}`)

  return countCommonPrefixGraphemes(
    markedText.slice(0, markerIndex),
    normalizedBlock,
  )
}

interface Candidate extends CommentDomPoint {
  position: number
}

function collectCommentDomPointCandidates(block: HTMLElement) {
  const points: Candidate[] = [{ container: block, offset: 0, position: 0 }]
  let position = 0

  const visit = (node: Node, childIndex: number) => {
    if (node.nodeType === node.TEXT_NODE) {
      const value = node.nodeValue ?? ''

      for (const offset of commentGraphemeBoundaries(value))
        points.push({ container: node, offset, position: position + offset })

      position += value.length

      return
    }
    if (
      node.nodeType === node.ELEMENT_NODE &&
      (node as Element).tagName === 'BR'
    ) {
      const parent = node.parentNode!

      points.push({ container: parent, offset: childIndex, position })
      position += 1
      points.push({ container: parent, offset: childIndex + 1, position })

      return
    }

    node.childNodes.forEach(visit)
  }

  block.childNodes.forEach(visit)
  points.push({ container: block, offset: block.childNodes.length, position })

  return points
}

// 一轮重排只投影每段一次，只有命中多节点段落的批注才需要候选位置。
function projectBlock(block: HTMLElement) {
  const text = serializeCommentDom(block)
  const normalized = normalizeCommentRichTextBlock(text)
  const boundaries = commentGraphemeBoundaries(normalized)

  const hasMarker = COMMENT_POINT_MARKERS.some(
    (marker) => !text.includes(marker),
  )

  const only = block.firstChild
  let points: Candidate[] | undefined
  let direct = false

  function pointAt(
    targetOffset: number,
    affinity: 'start' | 'end',
  ): CommentDomPoint | null {
    if (
      !hasMarker ||
      !Number.isInteger(targetOffset) ||
      targetOffset < 0 ||
      targetOffset >= boundaries.length
    )
      return null
    if (
      text === normalized &&
      only?.nodeType === block.TEXT_NODE &&
      !only.nextSibling
    ) {
      if (affinity === 'end' && targetOffset === 0)
        return { container: block, offset: 0 }
      if (affinity === 'start' && targetOffset === boundaries.length - 1)
        return { container: block, offset: 1 }

      return { container: only, offset: boundaries[targetOffset] }
    }

    if (!points) {
      points = collectCommentDomPointCandidates(block)

      // 字素可能被内联标签从中间截开。只有节点边界与整段分词一致才可直接比较 UTF-16 位置。
      const positions = new Set(boundaries)

      direct =
        text === normalized &&
        points.every((point) => positions.has(point.position))
    }

    const target = direct ? boundaries[targetOffset] : targetOffset

    // 多个 DOM 点可对应同一偏移。起点取最右端，终点取最左端。
    let low = 0
    let high = points.length
    let match: CommentDomPoint | null = null

    while (low < high) {
      const mid = (low + high) >>> 1
      const { container, offset, position } = points[mid]

      const current = direct
        ? position
        : projectedOffset(text.slice(0, position), text.slice(position))

      if (current === null) return null
      if (current === target) match = { container, offset }

      if (current < target || (current === target && affinity === 'start'))
        low = mid + 1
      else high = mid
    }

    return match
  }

  return {
    element: block,
    ordinal: Number(block.dataset.commentBlockOrdinal),
    text: normalized,
    length: boundaries.length - 1,
    pointAt,
  }
}

export function projectCommentDomNode(
  nodeElement: HTMLElement,
): CommentDomNodeProjection {
  const elements = [
    ...(nodeElement.matches('[data-comment-block-ordinal]')
      ? [nodeElement]
      : []),
    ...Array.from(
      nodeElement.querySelectorAll<HTMLElement>('[data-comment-block-ordinal]'),
    ),
  ].filter(
    (element) => element.closest('[data-comment-node-key]') === nodeElement,
  )

  const ordered = elements
    .map(projectBlock)
    .sort((left, right) => left.ordinal - right.ordinal)

  if (
    ordered.length === 0 ||
    ordered.some(
      (item, index) =>
        !Number.isInteger(item.ordinal) ||
        item.ordinal !== index ||
        item.text.length === 0,
    )
  ) {
    return EMPTY_COMMENT_DOM_PROJECTION
  }

  let cursor = 0

  const blocks = ordered.map((item, index) => {
    if (index > 0) cursor += 1

    const startGraphemeOffset = cursor

    cursor += item.length

    return {
      ...item,
      startGraphemeOffset,
      endGraphemeOffset: cursor,
    }
  })

  return {
    text: blocks.map((block) => block.text).join('\n'),
    blocks,
  }
}

export function findCommentDomBlockByOrdinal(
  projection: CommentDomNodeProjection,
  ordinal: number,
) {
  return projection.blocks.find((block) => block.ordinal === ordinal) ?? null
}

export function findCommentDomBlockAtOffset(
  projection: CommentDomNodeProjection,
  offset: number,
) {
  return (
    projection.blocks.find(
      (block) =>
        offset >= block.startGraphemeOffset &&
        offset <= block.endGraphemeOffset,
    ) ?? null
  )
}
