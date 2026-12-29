import { backgroundFailure } from '@/lib/diagnostics'
import type { RefObject } from 'react'
import type { CommentPageRect } from '@/modules/review/ui/anchors/geometry.ts'
import type { CommentAnchor } from '@/modules/review/contracts/anchors.ts'
import type { ResumeCommentThread } from '@/modules/review/contracts/threads'
import { useCallback, useEffect, useState } from 'react'
import { sha256Hex } from '@/modules/review/domain/anchors/document.ts'
import {
  commentDomGraphemeOffsetToPoint,
  findCommentDomBlockAtOffset,
  findCommentDomBlockByOrdinal,
  projectCommentDomNode,
} from '@/modules/review/ui/anchors/dom-projection.ts'
import { rangeToVisiblePageRects } from '@/modules/review/ui/anchors/geometry.ts'
import { relocateAnchor } from '@/modules/review/domain/anchors/relocate.ts'
import {
  COMMENT_HIDDEN_PAGE_SELECTOR,
  COMMENT_MEASUREMENT_SOURCE_SELECTOR,
} from '@/modules/review/ui/anchors/const.ts'

export interface CommentThreadGeometry {
  threadId: string
  anchor: CommentAnchor
  rects: CommentPageRect[]
}

function projectNode(node: HTMLElement) {
  const projection = projectCommentDomNode(node)

  return { ...projection, nodeTextHash: sha256Hex(projection.text) }
}

export function commentAnchorToRange(
  node: HTMLElement,
  originalAnchor: CommentAnchor,
  projection = projectNode(node),
) {
  const [sectionKey = '', entryId = '', fieldKey = ''] =
    originalAnchor.nodeKey.split('/')

  // 已解决期间正文可能发生过变化；重开后按当前 DOM 重定位，不能只沿用旧偏移。
  const relocated = relocateAnchor(originalAnchor, {
    nodeKey: originalAnchor.nodeKey,
    sectionKey,
    entryId,
    fieldKey,
    text: projection.text,
    blocks: projection.blocks,
    nodeTextHash: projection.nodeTextHash,
  })

  if (relocated.status !== 'anchored') return null

  const anchor = relocated.anchor

  const ordinalStartBlock = findCommentDomBlockByOrdinal(
    projection,
    anchor.blockOrdinal,
  )

  const startBlock =
    ordinalStartBlock &&
    anchor.startGraphemeOffset >= ordinalStartBlock.startGraphemeOffset &&
    anchor.startGraphemeOffset <= ordinalStartBlock.endGraphemeOffset
      ? ordinalStartBlock
      : findCommentDomBlockAtOffset(projection, anchor.startGraphemeOffset)

  const endBlock = findCommentDomBlockAtOffset(
    projection,
    anchor.endGraphemeOffset,
  )

  if (!startBlock || !endBlock) return null

  const localStart = anchor.startGraphemeOffset - startBlock.startGraphemeOffset
  const localEnd = anchor.endGraphemeOffset - endBlock.startGraphemeOffset

  if (
    localStart < 0 ||
    localEnd < 0 ||
    anchor.endGraphemeOffset <= anchor.startGraphemeOffset ||
    (startBlock.element === endBlock.element && localEnd <= localStart)
  ) {
    return null
  }

  const start = commentDomGraphemeOffsetToPoint(
    startBlock.element,
    localStart,
    'start',
  )

  const end = commentDomGraphemeOffsetToPoint(endBlock.element, localEnd, 'end')

  if (!start || !end) return null

  const range = node.ownerDocument.createRange()

  range.setStart(start.container, start.offset)
  range.setEnd(end.container, end.offset)

  return range.collapsed ? null : { range, anchor }
}

export function useHighlightGeometry({
  rootRef,
  threads,
  enabled,
  layoutRevision,
}: {
  rootRef: RefObject<HTMLElement | null>
  threads: ResumeCommentThread[]
  enabled: boolean
  layoutRevision?: string | number
}) {
  const [geometry, setGeometry] = useState<CommentThreadGeometry[]>([])

  const recompute = useCallback(() => {
    const root = rootRef.current

    if (!enabled || !root) {
      setGeometry([])

      return
    }

    const active = threads.filter(
      (thread) =>
        !thread.localOnly &&
        !thread.resolvedAt &&
        thread.anchorStatus !== 'detached',
    )

    if (!active.length) {
      setGeometry([])

      return
    }

    // 重排可能替换正文节点。仅在本轮按字段收集可见副本并复用投影。
    const keys = new Set(active.map((thread) => thread.anchor.nodeKey))

    const nodes = new Map<
      string,
      { node: HTMLElement; projection: ReturnType<typeof projectNode> }[]
    >()

    for (const node of root.querySelectorAll<HTMLElement>(
      '[data-comment-node-key]',
    )) {
      const key = node.dataset.commentNodeKey!

      if (
        !keys.has(key) ||
        node.closest(COMMENT_MEASUREMENT_SOURCE_SELECTOR) ||
        node.closest(COMMENT_HIDDEN_PAGE_SELECTOR)
      )
        continue

      const copies = nodes.get(key) ?? []

      copies.push({ node, projection: projectNode(node) })
      nodes.set(key, copies)
    }

    setGeometry(
      active.flatMap((thread) => {
        const ranges = (nodes.get(thread.anchor.nodeKey) ?? []).flatMap(
          ({ node, projection }) => {
            const resolved = commentAnchorToRange(
              node,
              thread.anchor,
              projection,
            )

            return resolved ? [resolved] : []
          },
        )

        const rects = ranges.flatMap(({ range }) =>
          rangeToVisiblePageRects(range),
        )

        return rects.length > 0
          ? [{ threadId: thread.id, anchor: ranges[0]!.anchor, rects }]
          : []
      }),
    )
  }, [enabled, rootRef, threads])

  useEffect(() => {
    const root = rootRef.current

    if (!enabled || !root) return

    let frame = 0

    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(recompute)
    }

    const observer = new ResizeObserver(schedule)

    observer.observe(root)

    root
      .querySelectorAll<HTMLElement>('[data-resume-page-index]')
      .forEach((page) => observer.observe(page))

    window.addEventListener('resize', schedule)
    window.addEventListener('resume:pagination-complete', schedule)
    document.fonts?.ready.then(schedule).catch(backgroundFailure.render)
    schedule()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', schedule)
      window.removeEventListener('resume:pagination-complete', schedule)
    }
  }, [enabled, layoutRevision, recompute, rootRef])

  return { geometry, recompute }
}
