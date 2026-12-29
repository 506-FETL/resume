import { toggleError } from '@/modules/share/contracts/publication'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import {
  Archive,
  History,
  MoreHorizontal,
  Power,
  Settings2,
  Trash2,
} from 'lucide-react'
import { useRef } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import useShareStore from '@/modules/share/store'
import { hasShareOperationDialog } from '@/modules/share/store/selectors'
import { linkName } from '../../utils'
import { buildShareUrl } from '@/modules/share/flows/presentation'
import CopyLinkButton from '../copy-link-button'

export default function CardActions({
  share,
  open,
}: {
  share: ResumeShareRecord
  open: boolean
}) {
  const {
    openSettingsDialog,
    openArchiveDialog,
    openDeleteDialog,
    openVersionDialog,
    setActive,
  } = useShareStore.getState()

  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const actionAfterCloseRef = useRef<(() => void) | null>(null)

  const busy = useShareStore((state) =>
    state.pendingShareIds.includes(share.id),
  )

  const operationInDialog = useShareStore((state) =>
    hasShareOperationDialog(state, share.id),
  )

  const archived = Boolean(share.archivedAt)
  const title = linkName(share)
  const url = buildShareUrl(share.token)

  const handleToggleActive = async () => {
    try {
      await setActive(share, !share.is_active)
      toast.success(share.is_active ? '链接已关闭' : '链接已启用')
    } catch (error) {
      toast.error(toggleError(error))
    }
  }

  return (
    <div
      role='group'
      aria-label={`${title}的操作`}
      className='flex shrink-0 items-center gap-1'
    >
      {open ? (
        !archived && (
          <Button
            size='sm'
            variant='ghost'
            className='gap-1.5 rounded-lg px-2 text-[13px] @max-[385px]/links:w-8'
            aria-label='编辑设置'
            disabled={busy}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true })
              openSettingsDialog(share.id)
            }}
          >
            <Settings2 className='size-4' />
            <span className='@max-[385px]/links:sr-only'>编辑设置</span>
          </Button>
        )
      ) : (
        <CopyLinkButton url={url} compact />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuTriggerRef}
            variant='ghost'
            size='icon-sm'
            aria-label={`更多操作：${title}`}
            disabled={busy}
            aria-busy={busy}
            className='text-muted-foreground shadow-none'
          >
            {busy && !operationInDialog ? (
              <Spinner />
            ) : (
              <MoreHorizontal className='size-4' />
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align='end'
          className='max-h-(--radix-dropdown-menu-content-available-height) w-48 overflow-y-auto overscroll-contain'
          onCloseAutoFocus={(event) => {
            const action = actionAfterCloseRef.current

            if (!action) return

            event.preventDefault()
            actionAfterCloseRef.current = null
            menuTriggerRef.current?.focus({ preventScroll: true })
            action()
          }}
        >
          <DropdownMenuGroup>
            <DropdownMenuItem
              disabled={busy || archived}
              onSelect={() => {
                actionAfterCloseRef.current = () => openSettingsDialog(share.id)
              }}
            >
              <Settings2 />
              编辑设置
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={busy || archived}
              onSelect={() => {
                actionAfterCloseRef.current = () => openVersionDialog(share.id)
              }}
            >
              <History />
              更换分享版本
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={busy || archived}
              onClick={handleToggleActive}
            >
              <Power />
              {share.is_active ? '关闭链接' : '启用链接'}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            {!archived && (
              <DropdownMenuItem
                disabled={busy}
                onSelect={() => {
                  actionAfterCloseRef.current = () =>
                    openArchiveDialog(share.id)
                }}
              >
                <Archive />
                归档分享
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant='destructive'
              disabled={busy}
              onSelect={() => {
                actionAfterCloseRef.current = () => openDeleteDialog(share.id)
              }}
            >
              <Trash2 />
              永久删除
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
