import type { ComponentProps, RefObject } from 'react'
import { AnimatePresence } from 'motion/react'
import { useEffect, useRef } from 'react'
import { CommentBookmark } from '@/flows/review/threads/components/threads/comment-bookmark'
import { CommentSurface } from '@/flows/review/threads/components/panel/comment-surface'
import useCurrentUser from '@/flows/identity/hooks/use-current-user'
import {
  useResumeCommentStore,
  ResumeCommentProvider,
} from '@/flows/review/threads/context'

type CommentSession = Pick<
  ComponentProps<typeof ResumeCommentProvider>,
  'access' | 'refreshAccess' | 'onAccessInvalidated'
>

export default function ShareResumeComments({
  access,
  refreshAccess,
  onAccessInvalidated,
  ...props
}: CommentSession & ComponentProps<typeof Comments>) {
  return (
    <ResumeCommentProvider
      access={access}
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
  allowComments,
  open,
  onOpenChange,
  layoutRevision,
  documentRevision,
}: {
  rootRef: RefObject<HTMLElement | null>
  sourceLabel: string
  allowComments: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  layoutRevision: string
  documentRevision: number
}) {
  const currentUser = useCurrentUser()

  const hasUnread = useResumeCommentStore((state) =>
    Object.values(state.threadReadStateById).some(
      (thread) =>
        thread.latestCommentEventSeq >
        Math.max(thread.lastReadEventSeq, state.lastReadEventSeq),
    ),
  )

  const selection = useResumeCommentStore((state) => state.selection)
  const setSelection = useResumeCommentStore((state) => state.setSelection)

  const setContentNotice = useResumeCommentStore(
    (state) => state.setContentNotice,
  )

  const previousRevisionRef = useRef(documentRevision)

  useEffect(() => {
    if (previousRevisionRef.current === documentRevision) return

    previousRevisionRef.current = documentRevision

    if (!selection) return

    setSelection(null)

    setContentNotice(
      '简历内容已更新，请重新选择文字后发送。已输入的评论草稿仍然保留。',
    )
  }, [documentRevision, selection, setContentNotice, setSelection])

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
        permissions={{
          canCreate: allowComments,
          canModerateAll: false,
          currentUserId: currentUser?.id ?? null,
        }}
        layoutRevision={layoutRevision}
        open={open}
        onOpenChange={onOpenChange}
      />
    </>
  )
}
