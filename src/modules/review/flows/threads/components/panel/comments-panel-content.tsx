import { backgroundFailure } from '@/lib/diagnostics'
import type { PendingCommentCreationSnapshot } from '@/modules/review/ui/store/types.ts'
import type { CommentThreadFilter } from '../thread-list'
import type { CommentPermissions } from '@/modules/review/contracts/threads'
import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  useResumeCommentContext,
  useResumeCommentStore,
} from '../../comment-context'
import { useCommentActions } from '../../hooks/use-comment-actions'
import { getUnreadCommentThreadIds } from '@/modules/review/ui/store/read-state.ts'
import { CommentComposer } from '../composer/comment-composer'
import { ThreadDetail } from '../thread-detail'
import { filterCommentThreads, ThreadList } from '../thread-list'

function UnavailableCommentDrafts() {
  const keys = useResumeCommentStore(
    useShallow((state) =>
      Object.keys(state.editTargetsByKey).filter((key) => {
        const target = state.editTargetsByKey[key]

        const thread = state
          .threads()
          .find((item) => item.id === target.threadId)

        const text = state.draftsByThreadKey[key]

        return (
          target.scopeId === state.scope?.id &&
          text?.trim() &&
          text !== target.originalBody &&
          !thread?.comments.some((comment) => comment.id === target.commentId)
        )
      }),
    ),
  )

  const drafts = useResumeCommentStore((state) => state.draftsByThreadKey)
  const clearDraft = useResumeCommentStore((state) => state.clearDraft)

  if (!keys.length) return null

  return (
    <div className='space-y-2 p-3 text-xs'>
      <p role='status'>原讨论已不可用。你仍可复制草稿。</p>
      {keys.map((key) => (
        <div key={key} className='space-y-1'>
          <Textarea
            aria-label='未保存的评论草稿'
            readOnly
            value={drafts[key]}
          />
          <Button size='xs' variant='ghost' onClick={() => clearDraft(key)}>
            放弃草稿
          </Button>
        </div>
      ))}
    </div>
  )
}

export default function CommentsPanelContent({
  sourceLabel,
  permissions,
  creationSnapshot,
  onCancelCreating,
  onFinishCreating,
  onBeginRelink,
  keyboardAwareReply,
}: {
  sourceLabel: string
  permissions: CommentPermissions
  creationSnapshot: PendingCommentCreationSnapshot | null
  onCancelCreating: () => void
  onFinishCreating: () => void
  onBeginRelink: (threadId: string) => void
  keyboardAwareReply: boolean
}) {
  const [filter, setFilter] = useState<CommentThreadFilter>('open')
  const { panelHeaderContent, loadError } = useResumeCommentContext()
  const ready = useResumeCommentStore((state) => !!state.scope)
  const actions = useCommentActions()

  const threads = useResumeCommentStore(useShallow((state) => state.threads()))

  const activeThreadId = useResumeCommentStore((state) => state.activeThreadId)

  const setActiveThread = useResumeCommentStore(
    (state) => state.setActiveThread,
  )

  const hidden = useResumeCommentStore((state) => state.highlightsHidden)
  const setHidden = useResumeCommentStore((state) => state.setHighlightsHidden)

  const unreadThreadIds = useResumeCommentStore(
    useShallow((state) =>
      getUnreadCommentThreadIds(
        state.threadReadStateById,
        state.lastReadEventSeq,
      ).filter((id) => state.threads().some((thread) => thread.id === id)),
    ),
  )

  const accessState = useResumeCommentStore((state) => state.accessState)
  const contentNotice = useResumeCommentStore((state) => state.contentNotice)

  const setContentNotice = useResumeCommentStore(
    (state) => state.setContentNotice,
  )

  const activeThread = activeThreadId
    ? threads.find((thread) => thread.id === activeThreadId)
    : null

  if (activeThread) {
    return (
      <ThreadDetail
        thread={activeThread}
        permissions={permissions}
        onBack={() => setActiveThread(null)}
        onBeginRelink={onBeginRelink}
        keyboardAwareReply={keyboardAwareReply}
      />
    )
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <header className='shrink-0 border-b px-4 pb-3 pt-4'>
        <div className='flex items-center gap-2'>
          <div className='min-w-0 flex-1'>
            <h2 className='font-semibold'>评论</h2>
            <p className='truncate text-xs text-muted-foreground'>
              {sourceLabel}
            </p>
          </div>
          {unreadThreadIds.length > 0 ? (
            <Badge>{`新评论 ${unreadThreadIds.length}`}</Badge>
          ) : null}
          {unreadThreadIds.length > 0 ? (
            <Button
              size='xs'
              variant='ghost'
              disabled={actions.pendingAction === 'comments:mark-all-read'}
              onClick={() =>
                actions.markAllRead().catch(backgroundFailure.save)
              }
            >
              全部已读
            </Button>
          ) : null}
          <Button
            size='icon-sm'
            variant='ghost'
            aria-label={hidden ? '显示评论高亮' : '隐藏评论高亮'}
            onClick={() => setHidden(!hidden)}
          >
            {hidden ? <Eye /> : <EyeOff />}
          </Button>
        </div>
        {accessState !== 'active' ? (
          <p className='mt-3 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground'>
            {accessState === 'read_only'
              ? '评论只读，无法新增或回复。'
              : '此版本评论已不可用，请刷新页面。'}
          </p>
        ) : null}
        {contentNotice ? (
          <div className='mt-3 flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-100'>
            <p className='flex-1'>{contentNotice}</p>
            <Button
              size='xs'
              variant='ghost'
              onClick={() => setContentNotice(null)}
            >
              知道了
            </Button>
          </div>
        ) : null}
        {panelHeaderContent}
        {loadError && accessState !== 'unavailable' ? (
          <div
            role='alert'
            className='mt-2 flex items-center justify-between gap-2 text-xs text-destructive'
          >
            {loadError}
            <Button
              size='xs'
              variant='ghost'
              onClick={() =>
                actions.refreshThreads().catch(backgroundFailure.request)
              }
            >
              重试
            </Button>
          </div>
        ) : null}
        {!creationSnapshot && actions.errorMessage ? (
          <p role='alert' className='mt-2 text-xs text-destructive'>
            {actions.errorMessage}
          </p>
        ) : null}
      </header>
      {!ready && !loadError && accessState !== 'unavailable' ? (
        <ContentSkeleton label='正在加载评论' />
      ) : null}
      {!ready ? null : creationSnapshot ? (
        <div className='min-h-0 flex-1 overflow-y-auto p-4'>
          <p className='mb-3 border-l-2 border-amber-300 pl-3 text-sm text-muted-foreground'>
            {creationSnapshot.selection.exactQuote}
          </p>
          <CommentComposer
            draftKey='new-thread'
            placeholder='写下你的评论…'
            autoFocus
            disabled={!permissions.canCreate}
            pending={actions.pendingAction === 'new-thread'}
            submitDisabled={actions.pendingAction !== null}
            onCancel={onCancelCreating}
            onSubmit={async (value) => {
              const saved = await actions.createThread(value, creationSnapshot)

              if (!saved) return false

              onFinishCreating()

              return true
            }}
          />
          {actions.errorMessage ? (
            <p role='alert' className='mt-2 text-xs text-destructive'>
              {actions.errorMessage}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <div className='grid shrink-0 grid-cols-3 gap-1 border-b p-2'>
            {(
              [
                ['open', '未解决'],
                ['resolved', '已解决'],
                ['detached', '失去锚点'],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                size='sm'
                variant={filter === value ? 'secondary' : 'ghost'}
                onClick={() => setFilter(value)}
              >
                {label}
                <span className='text-xs text-muted-foreground'>
                  {filterCommentThreads(threads, value).length}
                </span>
              </Button>
            ))}
          </div>
          <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
            {accessState === 'active' ? <UnavailableCommentDrafts /> : null}
            <ThreadList
              threads={threads}
              filter={filter}
              permissions={permissions}
              unreadThreadIds={unreadThreadIds}
              onSelect={actions.selectThread}
            />
          </div>
        </>
      )}
    </div>
  )
}
