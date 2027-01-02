import { backgroundFailure } from '@/lib/diagnostics'
import type { RefObject } from 'react'
import type { PendingCommentCreationSnapshot } from '@/modules/review/ui/store/types.ts'
import { resolveCommentPermissions } from '@/modules/review/domain/permissions'
import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { compareAnchorOverlap } from '@/modules/review/ui/anchors/selection.ts'
import {
  useResumeCommentClient,
  useResumeCommentContext,
  useResumeCommentStore,
} from '../../comment-context'
import { useCommentActions } from '../../hooks/use-comment-actions'
import { useCommentSelection } from '../../hooks/use-comment-selection'
import { useHighlightGeometry } from '../../hooks/use-highlight-geometry'
import { CommentsPanel } from './comments-panel'
import { HighlightOverlay } from '../selection/highlight-overlay'
import { RelinkStatusAlert } from '../selection/relink-status-alert'
import { SelectionAction } from '../selection/selection-action'
import { ThreadPicker } from '../thread-picker'

export function CommentSurface({
  rootRef,
  enabled = true,
  sourceLabel = '当前简历',
  currentUserId = null,
  layoutRevision,
  open: controlledOpen,
  onOpenChange,
}: {
  rootRef: RefObject<HTMLElement | null>
  enabled?: boolean
  sourceLabel?: string
  currentUserId?: string | null
  layoutRevision?: string | number
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const client = useResumeCommentClient()
  const { store } = useResumeCommentContext()
  const [internalOpen, setInternalOpen] = useState(false)

  const [creationSnapshot, setCreationSnapshot] =
    useState<PendingCommentCreationSnapshot | null>(null)

  const [picker, setPicker] = useState<{
    closing?: boolean
    threadIds: string[]
    point: { x: number; y: number }
  } | null>(null)

  const closePicker = useCallback(() => {
    setPicker((current) => current && { ...current, closing: true })
  }, [])

  const open = controlledOpen ?? internalOpen
  const scope = useResumeCommentStore((state) => state.scope)
  const scopeEpoch = useResumeCommentStore((state) => state.scopeEpoch)
  const selection = useResumeCommentStore((state) => state.selection)

  const threads = useResumeCommentStore(useShallow((state) => state.threads()))

  const activeThreadId = useResumeCommentStore((state) => state.activeThreadId)

  const hoveredThreadId = useResumeCommentStore(
    (state) => state.hoveredThreadId,
  )

  const relinkThreadId = useResumeCommentStore((state) => state.relinkThreadId)
  const cancelRelink = useResumeCommentStore((state) => state.cancelRelink)
  const setRelinkError = useResumeCommentStore((state) => state.setRelinkError)

  const setActiveThread = useResumeCommentStore(
    (state) => state.setActiveThread,
  )

  const setHoveredThread = useResumeCommentStore(
    (state) => state.setHoveredThread,
  )

  const highlightsHidden = useResumeCommentStore(
    (state) => state.highlightsHidden,
  )

  const accessState = useResumeCommentStore((state) => state.accessState)
  const access = client.getAccessContext()
  const actions = useCommentActions()
  const { selectThread } = actions

  const resolvedPermissions = resolveCommentPermissions(
    access,
    currentUserId,
    accessState === 'active',
  )

  const { clearSelection } = useCommentSelection({
    rootRef,
    documentHash: scope?.documentHash ?? '',
    enabled: enabled && !!scope && accessState !== 'unavailable',
  })

  const setOpen = useCallback(
    (value: boolean) => {
      if (controlledOpen === undefined) setInternalOpen(value)

      onOpenChange?.(value)

      if (!value) {
        clearSelection()
        setCreationSnapshot(null)
        store.getState().setActiveThread(null)
        store.getState().setHoveredThread(null)
      }
    },
    [clearSelection, controlledOpen, onOpenChange, store],
  )

  const { geometry } = useHighlightGeometry({
    rootRef,
    threads,
    enabled,
    layoutRevision: `${layoutRevision ?? ''}:${scope?.documentRevision ?? 0}`,
  })

  const handleHighlightHover = useCallback(
    (threadId: string | null) => {
      if (!open) return

      setHoveredThread(threadId)
    },
    [open, setHoveredThread],
  )

  const openThread = useCallback(
    (threadId: string) => {
      setPicker(null)
      setCreationSnapshot(null)
      selectThread(threadId).catch(backgroundFailure.save)
      setOpen(true)
    },
    [selectThread, setOpen],
  )

  const handleSelectionComment = useCallback(async () => {
    if (!selection || !scope) return
    if (relinkThreadId) {
      const thread = threads.find((item) => item.id === relinkThreadId)

      if (!thread) {
        setRelinkError('待关联的评论已不存在')

        return
      }

      const response = await actions.relinkThread(thread)

      if (!response) {
        setRelinkError('重新关联失败，请重新选择文字后再试')
        setActiveThread(thread.id)
        setOpen(true)

        return
      }

      clearSelection()
      cancelRelink()
      openThread(thread.id)

      return
    }

    const matching = threads.filter(
      (thread) =>
        !thread.resolvedAt &&
        thread.anchorStatus === 'anchored' &&
        compareAnchorOverlap(
          geometry.find((item) => item.threadId === thread.id)?.anchor ??
            thread.anchor,
          selection.anchor,
        ) !== 'none',
    )

    if (matching.length === 1) {
      openThread(matching[0]!.id)

      return
    }
    if (matching.length > 1) {
      const rect = selection.clientRects.at(-1)

      setPicker({
        threadIds: matching.map((thread) => thread.id),
        point: { x: rect?.right ?? 12, y: rect?.bottom ?? 12 },
      })

      return
    }

    setActiveThread(null)

    setCreationSnapshot({
      selection,
      scopeId: scope.id,
      scopeEpoch,
    })

    setOpen(true)
  }, [
    actions,
    cancelRelink,
    clearSelection,
    geometry,
    openThread,
    relinkThreadId,
    scope,
    scopeEpoch,
    selection,
    setActiveThread,
    setOpen,
    setRelinkError,
    threads,
  ])

  useEffect(() => {
    if (!creationSnapshot) return
    if (
      creationSnapshot.scopeId === scope?.id &&
      creationSnapshot.scopeEpoch === scopeEpoch
    ) {
      return
    }

    setCreationSnapshot(null)
  }, [creationSnapshot, scope?.id, scopeEpoch])

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (relinkThreadId) {
        clearSelection()
        cancelRelink()

        return
      }
      if (selection) {
        clearSelection()

        return
      }
      if (picker) {
        closePicker()

        return
      }
      if (activeThreadId) {
        setActiveThread(null)

        return
      }
      if (open) setOpen(false)
    }

    window.addEventListener('keydown', handleEscape)

    return () => window.removeEventListener('keydown', handleEscape)
  }, [
    activeThreadId,
    cancelRelink,
    clearSelection,
    open,
    picker,
    closePicker,
    relinkThreadId,
    selection,
    setActiveThread,
    setOpen,
  ])

  const pickedThreads = useMemo(
    () =>
      picker
        ? picker.threadIds.flatMap((id) => {
            const thread = threads.find((item) => item.id === id)

            return thread ? [thread] : []
          })
        : [],
    [picker, threads],
  )

  // 重新关联进行中：pendingAction 命中当前待关联线程的 relink key，
  // 用于让顶部提示栏与「关联到此处」按钮显示 loading 反馈。
  const relinking =
    relinkThreadId !== null &&
    actions.pendingAction === `thread:${relinkThreadId}:relink`

  return (
    <>
      <HighlightOverlay
        rootRef={rootRef}
        geometry={geometry}
        activeThreadId={open ? activeThreadId : null}
        hoveredThreadId={open ? hoveredThreadId : null}
        hidden={highlightsHidden}
        onHover={handleHighlightHover}
        onPick={(threadIds, point) => {
          if (threadIds.length === 1) openThread(threadIds[0]!)
          else setPicker({ threadIds, point })
        }}
      />
      <AnimatePresence initial={false}>
        {relinkThreadId && !open ? (
          <RelinkStatusAlert
            pending={relinking}
            onCancel={() => {
              clearSelection()
              cancelRelink()
            }}
          />
        ) : null}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {selection && !open && !picker ? (
          <SelectionAction
            selection={selection}
            disabled={!resolvedPermissions.canCreate}
            mode={relinkThreadId ? 'relink' : 'comment'}
            pending={relinking}
            onComment={() =>
              handleSelectionComment().catch(backgroundFailure.projection)
            }
          />
        ) : null}
      </AnimatePresence>
      {picker && (
        <ThreadPicker
          open={!picker.closing}
          threads={pickedThreads}
          point={picker.point}
          onSelect={openThread}
          onClose={closePicker}
          onClosed={() => setPicker(null)}
        />
      )}
      <CommentsPanel
        open={open}
        onOpenChange={setOpen}
        sourceLabel={sourceLabel}
        permissions={resolvedPermissions}
        creationSnapshot={creationSnapshot}
        onFinishCreating={() => setCreationSnapshot(null)}
        onCancelCreating={() => {
          setCreationSnapshot(null)
          setOpen(false)
        }}
      />
    </>
  )
}
