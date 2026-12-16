import { useRef } from 'react'
import {
  Download,
  FilePenLine,
  Maximize2,
  MoreHorizontal,
  PencilLine,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export default function CardActions({
  local,
  downloading,
  generating,
  onEdit,
  onPreview,
  onDerive,
  onShare,
  onInfo,
  onDelete,
}: {
  local: boolean
  downloading: boolean
  generating: boolean
  onEdit: () => void
  onPreview: () => void
  onDerive: () => void
  onShare: () => void
  onInfo: () => void
  onDelete: () => void
}) {
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const actionAfterCloseRef = useRef<(() => void) | null>(null)
  const shareLabel = local ? '备份' : '分享'
  const ShareIcon = local ? Download : Share2

  return (
    <div className='flex h-6 shrink-0 items-center text-muted-foreground @xs/card:gap-0.5'>
      <Button
        size='icon-sm'
        variant='ghost'
        onClick={onShare}
        className='hidden @xs/card:inline-flex'
        disabled={downloading}
        aria-busy={downloading}
        aria-label={shareLabel}
        title={
          local ? '下载含正文与排版的本地备份，请妥善保管个人信息' : '分享'
        }
      >
        {downloading ? <Spinner /> : <ShareIcon />}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuTriggerRef}
            size='icon'
            variant='ghost'
            className='@xs/card:size-8'
            aria-label='简历更多操作'
          >
            <MoreHorizontal className='size-[18px]' />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align='end'
          className='min-w-40'
          onCloseAutoFocus={(event) => {
            const action = actionAfterCloseRef.current

            if (!action) return

            event.preventDefault()
            actionAfterCloseRef.current = null
            menuTriggerRef.current?.focus({ preventScroll: true })
            action()
          }}
        >
          <DropdownMenuItem
            onSelect={() => {
              actionAfterCloseRef.current = onEdit
            }}
          >
            <PencilLine />
            继续编辑
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              actionAfterCloseRef.current = onPreview
            }}
          >
            <Maximize2 />
            放大预览
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={generating}
            onSelect={() => {
              actionAfterCloseRef.current = onDerive
            }}
          >
            <Sparkles />
            创建岗位版本
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={downloading}
            onSelect={() => {
              actionAfterCloseRef.current = onShare
            }}
          >
            {downloading ? <Spinner /> : <ShareIcon />}
            {local ? '下载备份' : '分享'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              actionAfterCloseRef.current = onInfo
            }}
          >
            <FilePenLine />
            编辑信息
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              actionAfterCloseRef.current = onDelete
            }}
            className='text-destructive'
          >
            <Trash2 />
            删除简历
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
