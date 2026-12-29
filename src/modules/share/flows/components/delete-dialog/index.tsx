import type { MouseEvent } from 'react'
import {
  ShareChangeUnconfirmed,
  ShareSettingsConflict,
} from '@/modules/share/contracts/publication'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Spinner } from '@/components/ui/spinner'
import useShareStore from '@/modules/share/flows/store'
import { useShareDialogFocus } from '../../hooks/use-share-dialog-focus'
import { useShareDialogSnapshot } from '../../hooks/use-share-dialog-snapshot'

export default function DeleteDialog({
  returnFocusTo,
}: {
  returnFocusTo?: HTMLElement | null
}) {
  const deleteDialogOpen = useShareStore((state) => state.deleteDialogOpen)
  const deleteShareId = useShareStore((state) => state.deleteShareId)

  const renderedShare = useShareDialogSnapshot(deleteDialogOpen, deleteShareId)

  const busy = useShareStore((state) =>
    Boolean(deleteShareId && state.pendingShareIds.includes(deleteShareId)),
  )

  const { closeDeleteDialog, remove } = useShareStore.getState()

  const dialogFocus = useShareDialogFocus(returnFocusTo)

  const handleDelete = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()

    if (!renderedShare || renderedShare.id !== deleteShareId) return

    try {
      await remove(renderedShare)
      toast.success('分享链接已永久删除')
    } catch (error) {
      if (error instanceof ShareSettingsConflict) {
        closeDeleteDialog()
        toast.error(error.message)

        return
      }

      toast.error(
        error instanceof ShareChangeUnconfirmed ? error.message : '删除失败',
      )
    }
  }

  return (
    <AlertDialog
      open={deleteDialogOpen}
      onOpenChange={(open) => {
        if (!open && !busy) closeDeleteDialog()
      }}
    >
      <AlertDialogContent
        {...dialogFocus}
        className='flex max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] flex-col overflow-hidden'
      >
        <AlertDialogHeader className='min-h-0 overflow-y-auto overscroll-contain'>
          <AlertDialogTitle>永久删除分享链接？</AlertDialogTitle>
          <AlertDialogDescription className='break-words'>
            删除「
            {renderedShare?.label || '未命名链接'}
            」后，全部发布批次、访问记录和评论都会永久删除且无法恢复。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className='shrink-0'>
          <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
          <AlertDialogAction
            variant='destructive'
            disabled={!deleteShareId || busy}
            onClick={handleDelete}
          >
            {busy && <Spinner data-icon='inline-start' />}
            永久删除
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
