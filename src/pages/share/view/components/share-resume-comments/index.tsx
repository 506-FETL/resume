import type { ComponentProps, RefObject } from 'react'
import { AnimatePresence } from 'motion/react'
import { CommentBookmark } from '@/modules/review/flows/threads/components/comment-bookmark'
import { CommentSurface } from '@/modules/review/flows/threads/components/panel/comment-surface'
import useCurrentUser from '@/modules/identity/flows/hooks/use-current-user'
import {
  useResumeCommentStore,
  ResumeCommentProvider,
} from '@/modules/review/flows/threads/context'

type CommentSession = Pick<
  ComponentProps<typeof ResumeCommentProvider>,
  'access' | 'refreshAccess' | 'onAccessInvalidated' | 'documentRevision'
>

export default function ShareResumeComments({
  access,
  documentRevision,
  refreshAccess,
  onAccessInvalidated,
  ...props
}: CommentSession & ComponentProps<typeof Comments>) {
  return (
    <ResumeCommentProvider
      access={access}
      documentRevision={documentRevision}
      refreshAccess={refreshAccess}
      onAccessInvalidated={onAccessInvalidated}
    >
      <Comments {...props} />
    </ResumeCommentProvider>
  )
}

function Comments({
  rootRef,
  sourceLabel,
  open,
  onOpenChange,
  layoutRevision,
}: {
  rootRef: RefObject<HTMLElement | null>
  sourceLabel: string
  open: boolean
  onOpenChange: (open: boolean) => void
  layoutRevision: string
}) {
  const currentUser = useCurrentUser()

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
        {!open ? (
          <CommentBookmark
            unread={hasUnread}
            onOpen={() => onOpenChange(true)}
          />
        ) : null}
      </AnimatePresence>
      <CommentSurface
        rootRef={rootRef}
        sourceLabel={sourceLabel}
        currentUserId={currentUser?.id ?? null}
        layoutRevision={layoutRevision}
        open={open}
        onOpenChange={onOpenChange}
      />
    </>
  )
}
