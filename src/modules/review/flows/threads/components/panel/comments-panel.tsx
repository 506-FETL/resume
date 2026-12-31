import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import type { PendingCommentCreationSnapshot } from '@/modules/review/ui/store/types.ts'
import type { CommentPermissions } from '@/modules/review/contracts/threads'
import { createDeferredComponent } from '@/components/deferred-content'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@/components/ui/drawer'
import { useResumeCommentStore } from '../../comment-context'
import { useCommentMobileLayout } from '../../hooks/use-comment-mobile-layout'

const PanelBody = createDeferredComponent(
  () => import('./comments-panel-content'),
  '评论面板',
)

export function CommentsPanel({
  open,
  onOpenChange,
  sourceLabel,
  permissions,
  creationSnapshot,
  onCancelCreating,
  onFinishCreating,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sourceLabel: string
  permissions: CommentPermissions
  creationSnapshot: PendingCommentCreationSnapshot | null
  onCancelCreating: () => void
  onFinishCreating: () => void
}) {
  const isMobile = useCommentMobileLayout()
  const beginRelink = useResumeCommentStore((state) => state.beginRelink)

  const body = (
    <PanelBody
      sourceLabel={sourceLabel}
      permissions={permissions}
      creationSnapshot={creationSnapshot}
      onCancelCreating={onCancelCreating}
      onFinishCreating={onFinishCreating}
      keyboardAwareReply={isMobile}
      onBeginRelink={(threadId) => {
        beginRelink(threadId)
        onOpenChange(false)
      }}
    />
  )

  return (
    <Drawer
      key={isMobile ? 'mobile' : 'desktop'}
      open={open}
      onOpenChange={onOpenChange}
    >
      <DrawerContent
        data-resume-comment-ui
        aria-label='简历评论'
        direction={isMobile ? 'down' : 'right'}
        keyboardAware={isMobile}
        onCloseAutoFocus={(event) =>
          restoreDialogFocus(
            event,
            document.querySelector<HTMLButtonElement>(
              '[data-resume-comment-trigger]',
            ),
          )
        }
        overlayClassName='supports-backdrop-filter:backdrop-blur-none'
        className={
          isMobile
            ? undefined
            : '[--drawer-content-width:min(400px,calc(100vw-1rem))]'
        }
      >
        <DrawerTitle className='sr-only'>简历评论</DrawerTitle>
        <DrawerDescription className='sr-only'>{sourceLabel}</DrawerDescription>
        {body}
      </DrawerContent>
    </Drawer>
  )
}
