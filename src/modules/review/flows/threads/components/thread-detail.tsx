import { getSectionLabel } from '@/modules/resume/contracts/fields'
import { fieldLabel } from '@/modules/resume/contracts/field-labels'
import { Spinner } from '@/components/ui/spinner'
import type { ReactNode } from 'react'
import type {
  CommentPermissions,
  ResumeCommentThread,
} from '@/modules/review/contracts/threads'
import { ArrowLeft, Link2, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useResumeCommentStore } from '../context'
import { useCommentActions } from '../hooks/use-comment-actions'
import { CommentComposer } from './composer/comment-composer'
import { CommentTree } from './comment-tree'
import { canResolveThread } from '@/modules/review/domain/permissions'

function formatCommentField(nodeKey: string) {
  const [sectionKey = '', , fieldKey = ''] = nodeKey.split('/')
  const section = getSectionLabel(sectionKey)
  const field = fieldLabel(fieldKey)

  return [section, field].filter(Boolean).join(' · ')
}

export function ThreadDetail({
  thread,
  permissions,
  onBack,
  onBeginRelink,
  keyboardAwareReply = false,
  footer,
}: {
  thread: ResumeCommentThread
  permissions: CommentPermissions
  onBack: () => void
  onBeginRelink: (threadId: string) => void
  keyboardAwareReply?: boolean
  footer?: ReactNode
}) {
  const actions = useCommentActions()

  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)

  const [replyTarget, setReplyTarget] = useState<{
    commentId: string
    displayName: string
  } | null>(null)

  const relinkThreadId = useResumeCommentStore((state) => state.relinkThreadId)
  const relinkError = useResumeCommentStore((state) => state.relinkError)
  const cancelRelink = useResumeCommentStore((state) => state.cancelRelink)
  const deleteKey = `thread:${thread.id}:delete`

  const deleting = useResumeCommentStore(
    (state) => state.pendingEntities[deleteKey],
  )

  const deleteError = useResumeCommentStore(
    (state) => state.mutationErrors[deleteKey],
  )

  const canResolve = canResolveThread(thread, permissions)

  const resolving = actions.pendingAction === `thread:${thread.id}:resolve`
  const reopening = actions.pendingAction === `thread:${thread.id}:reopen`

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <header className='flex shrink-0 items-center gap-2 border-b px-3 py-2'>
        <Button
          size='icon-sm'
          variant='ghost'
          aria-label='返回评论列表'
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <div className='min-w-0 flex-1'>
          <p className='truncate border-l-2 border-amber-300 pl-2 text-xs text-muted-foreground'>
            {thread.anchor.exactQuote}
          </p>
        </div>
        {canResolve && !thread.resolvedAt ? (
          <Button
            size='sm'
            variant='ghost'
            disabled={resolving}
            onClick={() => actions.resolveThread(thread)}
          >
            {resolving ? <Spinner /> : null}
            {resolving ? '解决中…' : '解决'}
          </Button>
        ) : null}
        {canResolve && thread.resolvedAt ? (
          <Button
            size='sm'
            variant='ghost'
            disabled={reopening}
            onClick={() => actions.reopenThread(thread)}
          >
            {reopening ? <Spinner /> : <RotateCcw />}
            {reopening ? '重开中…' : '重开'}
          </Button>
        ) : null}
        {permissions.canModerateAll ? (
          deleteTarget === thread.id ? (
            <div className='flex items-center gap-1'>
              <Button
                size='xs'
                variant='destructive'
                disabled={deleting}
                onClick={() => actions.deleteThread(thread)}
              >
                确认删除
              </Button>
              <Button
                size='xs'
                variant='ghost'
                onClick={() => setDeleteTarget(null)}
              >
                取消
              </Button>
            </div>
          ) : (
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label='删除评论线程'
              disabled={deleting}
              onClick={() => setDeleteTarget(thread.id)}
            >
              <Trash2 />
            </Button>
          )
        ) : null}
      </header>
      {thread.anchorStatus === 'detached' ? (
        <div className='m-3 rounded-lg border border-dashed bg-muted/40 p-3 text-sm text-muted-foreground'>
          <p>原文字已变化，这条评论暂时无法定位。</p>
          <p className='mt-2 text-xs'>
            原选区：“
            {thread.anchor.exactQuote}”
          </p>
          <p className='mt-1 text-xs'>
            原字段：
            {formatCommentField(thread.anchor.nodeKey)}
          </p>
          {relinkThreadId === thread.id ? (
            <div className='mt-3 rounded-md bg-background p-2'>
              <p className='text-xs text-foreground'>
                请回到简历正文选择新文字，再点击“关联到此处”。
              </p>
              {relinkError ? (
                <p role='alert' className='mt-1 text-xs text-destructive'>
                  {relinkError}
                </p>
              ) : null}
              <Button
                className='mt-2'
                size='xs'
                variant='ghost'
                onClick={cancelRelink}
              >
                取消重新关联
              </Button>
            </div>
          ) : canResolve ? (
            <Button
              className='mt-2'
              size='sm'
              variant='outline'
              onClick={() => onBeginRelink(thread.id)}
            >
              <Link2 />
              重新关联
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className='min-h-0 flex-1 overflow-y-auto px-4'>
        <CommentTree
          comments={thread.comments}
          thread={thread}
          permissions={permissions}
          onReply={setReplyTarget}
        />
      </div>
      {actions.errorMessage || deleteError ? (
        <p role='alert' className='shrink-0 px-4 py-2 text-xs text-destructive'>
          {actions.errorMessage ?? deleteError}
        </p>
      ) : null}
      {permissions.canCreate && !thread.resolvedAt ? (
        <div
          className={cn(
            'shrink-0 border-t bg-popover p-3',
            keyboardAwareReply &&
              'will-change-[padding-bottom] transition-[padding-bottom] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] focus-within:pb-[calc(0.75rem+env(safe-area-inset-bottom,0px)+var(--drawer-keyboard-inset,0px))] motion-reduce:transition-none',
          )}
        >
          {replyTarget ? (
            <div className='mb-2 flex items-center justify-between rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground'>
              <span className='truncate'>回复 {replyTarget.displayName}</span>
              <Button
                size='xs'
                variant='ghost'
                onClick={() => setReplyTarget(null)}
              >
                取消
              </Button>
            </div>
          ) : null}
          <CommentComposer
            draftKey={`reply:${thread.id}:${replyTarget?.commentId ?? 'root'}`}
            placeholder={
              replyTarget ? `回复 ${replyTarget.displayName}…` : '回复…'
            }
            submitDisabled={actions.pendingAction !== null}
            pending={actions.pendingAction?.startsWith('reply:')}
            onSubmit={async (value) => {
              const response = await actions.createReply(
                thread,
                value,
                replyTarget?.commentId,
              )

              if (response) setReplyTarget(null)

              return Boolean(response)
            }}
          />
        </div>
      ) : null}
      {footer}
    </div>
  )
}
