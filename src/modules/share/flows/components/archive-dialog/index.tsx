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

export default function ArchiveDialog({
  returnFocusTo,
}: {
  returnFocusTo?: HTMLElement | null
}) {
  const archiveDialogOpen = useShareStore((state) => state.archiveDialogOpen)
  const archiveShareId = useShareStore((state) => state.archiveShareId)

  const renderedShare = useShareDialogSnapshot(
    archiveDialogOpen,
    archiveShareId,
  )

  const busy = useShareStore((state) =>
    Boolean(archiveShareId && state.pendingShareIds.includes(archiveShareId)),
  )

  const { closeArchiveDialog, archive } = useShareStore.getState()

  const dialogFocus = useShareDialogFocus(returnFocusTo)

  const handleArchive = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()

    if (!renderedShare || renderedShare.id !== archiveShareId) return

    try {
      await archive(renderedShare)
      toast.success('分享已归档')
    } catch (error) {
      if (error instanceof ShareSettingsConflict) {
        closeArchiveDialog()
        toast.error(error.message)

        return
      }

      toast.error(
        error instanceof ShareChangeUnconfirmed ? error.message : '归档失败',
      )
    }
  }

  return (
    <AlertDialog
      open={archiveDialogOpen}
      onOpenChange={(open) => {
        if (!open && !busy) closeArchiveDialog()
      }}
    >
      <AlertDialogContent
        {...dialogFocus}
        className='flex max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] flex-col overflow-hidden'
      >
        <AlertDialogHeader className='min-h-0 overflow-y-auto overscroll-contain'>
          <AlertDialogTitle>归档分享链接？</AlertDialogTitle>
          <AlertDialogDescription className='break-words'>
            归档「
            {renderedShare?.label || '未命名链接'}
            」后，外部访问会立即失效；发布批次和评论仍会保留，之后可在评论来源中继续审阅。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className='shrink-0'>
          <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
          <AlertDialogAction
            disabled={!archiveShareId || busy}
            onClick={handleArchive}
          >
            {busy && <Spinner data-icon='inline-start' />}
            确认归档
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
