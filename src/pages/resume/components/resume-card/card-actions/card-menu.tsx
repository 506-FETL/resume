import type { EditAction } from '..'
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

export default function CardMenu({
  defaultOpen,
  local,
  downloading,
  canDerive,
  edit,
  onPreview,
  onDerive,
  onShare,
  onInfo,
  onDelete,
}: {
  defaultOpen: boolean
  local: boolean
  downloading: boolean
  canDerive: boolean
  edit: EditAction
  onPreview: () => void
  onDerive: () => void
  onShare: () => void
  onInfo: () => void
  onDelete: () => void
}) {
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const actionAfterCloseRef = useRef<(() => void) | null>(null)
  const ShareIcon = local ? Download : Share2

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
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

          const trigger = menuTriggerRef.current

          if (!trigger?.isConnected || trigger.closest('[inert]')) return

          trigger.focus({ preventScroll: true })
          action()
        }}
      >
        {/* 选择时即登记编辑，避免菜单退出期间上一笔岗位绑定先跳转。 */}
        <DropdownMenuItem disabled={edit.disabled} onSelect={edit.run}>
          <PencilLine />
          {edit.label}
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
          disabled={!canDerive}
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
  )
}
