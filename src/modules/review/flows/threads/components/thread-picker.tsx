import type { ResumeCommentThread } from '@/modules/review/contracts/threads'
import { useRef } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'

export function ThreadPicker({
  open,
  threads,
  point,
  onSelect,
  onClose,
  onClosed,
}: {
  open: boolean
  threads: ResumeCommentThread[]
  point: { x: number; y: number }
  onSelect: (threadId: string) => void
  onClose: () => void
  onClosed: () => void
}) {
  const openerRef = useRef<HTMLElement | null>(null)

  return (
    <Popover
      modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <PopoverAnchor
        className='pointer-events-none fixed'
        style={{ left: point.x, top: point.y }}
      />
      <PopoverContent
        data-resume-comment-ui
        aria-label='选择评论线程'
        align='start'
        sideOffset={8}
        collisionPadding={12}
        className='z-60 w-[min(20rem,calc(100vw-1.5rem))] gap-0 overflow-hidden rounded-xl p-0 shadow-2xl'
        onOpenAutoFocus={() => {
          const target = document.activeElement

          if (target instanceof HTMLElement) openerRef.current = target
        }}
        onCloseAutoFocus={(event) => {
          // 选择评论后由详情面板接管焦点，仅取消时回到原文。
          if (!open) {
            restoreDialogFocus(event, openerRef.current)
            onClosed()
          }
        }}
        // 由评论面板统一处理 Escape，优先清除已有选区。
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <div className='flex items-center justify-between border-b px-3 py-2'>
          <p className='text-sm font-medium'>{threads.length} 条评论</p>
          <Button
            size='icon-sm'
            className='max-md:size-10'
            variant='ghost'
            aria-label='关闭'
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        <div className='max-h-[min(20rem,calc(var(--radix-popover-content-available-height)-3rem))] space-y-1 overflow-y-auto p-2'>
          {threads.map((thread) => {
            const root = thread.comments.find(
              (comment) => comment.parentId === null,
            )

            return (
              <Button
                key={thread.id}
                variant='ghost'
                className='h-auto w-full items-start justify-start whitespace-normal p-2 text-left'
                onClick={() => onSelect(thread.id)}
              >
                <span className='min-w-0 space-y-1'>
                  <span className='line-clamp-1 block border-l-2 border-amber-300 pl-2 text-xs text-muted-foreground'>
                    {thread.anchor.exactQuote}
                  </span>
                  <span className='line-clamp-2 block text-sm'>
                    {root?.deletedAt ? '原评论已删除' : root?.body}
                  </span>
                  <span className='block text-xs text-muted-foreground'>
                    {root?.author.displayName ?? '已删除用户'}
                  </span>
                </span>
              </Button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
