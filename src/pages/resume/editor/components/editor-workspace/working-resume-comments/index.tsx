import type { RefObject } from 'react'
import { AnimatePresence } from 'motion/react'
import { CommentBookmark } from '@/modules/review/flows/threads/components/threads/comment-bookmark'
import { CommentSurface } from '@/modules/review/flows/threads/components/panel/comment-surface'
import { useResumeCommentStore } from '@/modules/review/flows/threads/context'
import { useWorkingDocumentCommentSync } from '../../../hooks/use-comment-review-mode'

export function WorkingResumeComments({
  resumeId,
  syncWorkingDocument,
  rootRef,
  sourceLabel,
  currentUserId,
  open,
  bookmarkVisible,
  onOpenChange,
  layoutRevision,
}: {
  resumeId: string
  syncWorkingDocument: boolean
  rootRef: RefObject<HTMLElement | null>
  sourceLabel: string
  currentUserId: string | null
  open: boolean
  bookmarkVisible: boolean
  onOpenChange: (open: boolean) => void
  layoutRevision: string
}) {
  useWorkingDocumentCommentSync(resumeId, syncWorkingDocument)

  const hasUnread = useResumeCommentStore((state) =>
    Object.values(state.threadReadStateById).some(
      (thread) =>
        thread.latestCommentEventSeq >
        Math.max(thread.lastReadEventSeq, state.lastReadEventSeq),
    ),
  )

  return (
    <>
      <AnimatePresence initial={false}>
        {!open && bookmarkVisible ? (
          <CommentBookmark
            unread={hasUnread}
            onOpen={() => onOpenChange(true)}
          />
        ) : null}
      </AnimatePresence>
      <CommentSurface
        rootRef={rootRef}
        sourceLabel={sourceLabel}
        currentUserId={currentUserId}
        layoutRevision={layoutRevision}
        open={open}
        onOpenChange={onOpenChange}
      />
    </>
  )
}
