import type { RefObject } from 'react'
import type { PendingCommentSelection } from '@/modules/review/ui/store/types.ts'
import { useCallback, useEffect, useEffectEvent } from 'react'
import { rangeToVisiblePageRects } from '@/modules/review/ui/anchors/geometry.ts'
import { resolveCommentSelection } from '@/modules/review/ui/anchors/selection.ts'
import { useResumeCommentContext } from '../context'

interface UseCommentSelectionOptions {
  rootRef: RefObject<HTMLElement | null>
  documentHash: string
  enabled: boolean
  onInvalidSelection?: () => void
}

function toPendingSelection(
  resolved: NonNullable<ReturnType<typeof resolveCommentSelection>>,
): PendingCommentSelection | null {
  const pageRects = rangeToVisiblePageRects(resolved.range)

  if (pageRects.length === 0) return null

  return {
    anchor: resolved.anchor,
    exactQuote: resolved.anchor.exactQuote,
    originalPageIndex: pageRects[0]?.pageIndex ?? null,
    clientRects: Array.from(resolved.range.getClientRects()).map((rect) => ({
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    })),
  }
}

export function useCommentSelection({
  rootRef,
  documentHash,
  enabled,
  onInvalidSelection,
}: UseCommentSelectionOptions) {
  const { store, client } = useResumeCommentContext()

  const clearSelection = useCallback(() => {
    store.getState().setSelection(null)
    window.getSelection()?.removeAllRanges()
  }, [store])

  const evaluate = useEffectEvent(() => {
    const root = rootRef.current
    const selection = window.getSelection()

    if (
      !root ||
      !selection ||
      selection.rangeCount !== 1 ||
      selection.isCollapsed
    ) {
      store.getState().setSelection(null)

      return
    }

    const range = selection.getRangeAt(0)

    if (!root.contains(range.commonAncestorContainer)) {
      store.getState().setSelection(null)

      return
    }

    const resolved = resolveCommentSelection(range, { documentHash })

    const canQuote =
      resolved &&
      (client.getAccessContext().kind !== 'share' ||
        store.getState().scope?.nodeOrder.includes(resolved.anchor.nodeKey))

    const pending = canQuote ? toPendingSelection(resolved) : null

    store.getState().setSelection(pending)

    if (!pending) onInvalidSelection?.()
  })

  useEffect(() => {
    const root = rootRef.current

    if (!enabled || !documentHash || !root) return

    const events = new AbortController()
    let selecting: 'idle' | 'dragging' | 'done' = 'idle'
    let timer: ReturnType<typeof setTimeout> | undefined

    function cancel() {
      clearTimeout(timer)
      selecting = 'idle'
      store.getState().setSelection(null)
    }

    function schedule() {
      if (selecting !== 'done') return

      clearTimeout(timer)
      timer = setTimeout(() => evaluate(), 120)
    }

    function start(event: PointerEvent) {
      if ((event.target as Element).closest('[data-resume-comment-ui]')) return

      cancel()
      selecting = 'dragging'
    }

    function finish() {
      if (selecting !== 'dragging') return

      selecting = 'done'
      schedule()
    }

    function keyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') cancel()
      else if (
        event.shiftKey ||
        (event.key.toLowerCase() === 'a' && (event.metaKey || event.ctrlKey))
      ) {
        cancel()
        selecting = 'dragging'
      }
    }

    root.addEventListener('pointerdown', start, { signal: events.signal })

    document.addEventListener('pointerup', finish, {
      signal: events.signal,
      capture: true,
    })

    document.addEventListener('pointercancel', finish, {
      signal: events.signal,
    })

    root.addEventListener('keydown', keyDown, { signal: events.signal })
    root.addEventListener('keyup', finish, { signal: events.signal })

    document.addEventListener('selectionchange', schedule, {
      signal: events.signal,
    })

    window.addEventListener('blur', cancel, { signal: events.signal })

    document.addEventListener('visibilitychange', cancel, {
      signal: events.signal,
    })

    return () => {
      events.abort()
      cancel()
    }
  }, [enabled, documentHash, rootRef, store])

  return { clearSelection }
}
