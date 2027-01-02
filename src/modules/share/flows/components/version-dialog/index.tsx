import {
  ShareChangeUnconfirmed,
  ShareSettingsConflict,
} from '@/modules/share/contracts/publication'
import type { VersionDialogSelection } from '../../types'
import type { CurrentResumeShareSnapshotProvider } from '@/modules/share/contracts/share.types'
import { useLayoutEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import useShareStore from '@/modules/share/store'
import { useShareDialogFocus } from '../../hooks/use-share-dialog-focus'
import { useShareDialogSnapshot } from '../../hooks/use-share-dialog-snapshot'
import {
  isPublishableVersionSelection,
  toVersionDialogSelection,
} from '@/modules/share/flows/presentation'
import VersionSelector from '../version-selector'

interface VersionDialogProps {
  returnFocusTo?: HTMLElement | null
  getCurrentSnapshot: CurrentResumeShareSnapshotProvider
}

export default function VersionDialog({
  returnFocusTo,
  getCurrentSnapshot,
}: VersionDialogProps) {
  const versionDialogOpen = useShareStore((state) => state.versionDialogOpen)
  const versionShareId = useShareStore((state) => state.versionShareId)

  const pending = useShareStore((state) =>
    Boolean(
      state.versionShareId &&
      state.pendingShareIds.includes(state.versionShareId),
    ),
  )

  const renderedShare = useShareDialogSnapshot(
    versionDialogOpen,
    versionShareId,
  )

  const { publishRelease, closeVersionDialog } = useShareStore.getState()
  const dialogFocus = useShareDialogFocus(returnFocusTo)

  const [selection, setSelection] = useState<VersionDialogSelection>({
    kind: 'current',
  })

  const [submitting, setSubmitting] = useState(false)

  const busy = submitting || pending

  useLayoutEffect(() => {
    if (!versionDialogOpen || !renderedShare) return

    setSelection(toVersionDialogSelection(renderedShare.source))
  }, [renderedShare, versionDialogOpen])

  const handlePublish = async () => {
    if (busy || !renderedShare || !isPublishableVersionSelection(selection))
      return

    if (
      renderedShare.purpose === 'application' &&
      selection.kind === 'current'
    ) {
      toast.error('正式投递链接需要固定版本，请选择历史版本')

      return
    }

    setSubmitting(true)

    try {
      const { resolveResumeShareRelease } =
        await import('@/modules/share/flows/publication/source')

      const release = await resolveResumeShareRelease({
        resumeId: renderedShare.resume_id,
        displayName: renderedShare.display_name,
        selection,
        getCurrentSource: getCurrentSnapshot,
      })

      await publishRelease(renderedShare, release)
      toast.success('已发布所选版本')
      closeVersionDialog()
    } catch (error) {
      if (
        error instanceof ShareSettingsConflict ||
        error instanceof ShareChangeUnconfirmed
      ) {
        closeVersionDialog()
        toast.error(error.message)

        return
      }

      toast.error(error instanceof Error ? error.message : '发布失败，请重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={versionDialogOpen}
      onOpenChange={(open) => {
        if (!open && !busy) closeVersionDialog()
      }}
    >
      <DialogContent
        {...dialogFocus}
        className='flex max-h-[calc(100dvh-2rem)] min-w-0 flex-col overflow-hidden sm:max-w-lg'
      >
        <DialogHeader className='shrink-0 pr-6'>
          <DialogTitle>更换分享版本</DialogTitle>
          <DialogDescription className='wrap-anywhere'>
            原链接的访客将看到「
            {renderedShare?.label ||
              renderedShare?.display_name ||
              '未命名链接'}
            」的新版本。
          </DialogDescription>
        </DialogHeader>

        <div className='scrollbar-thin-subtle min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto overscroll-contain'>
          <VersionSelector
            value={selection}
            currentDisabled={renderedShare?.purpose === 'application'}
            key={renderedShare?.id}
            resumeId={renderedShare?.resume_id ?? null}
            source={renderedShare?.source}
            disabled={!versionDialogOpen || !renderedShare || busy}
            onChange={setSelection}
          />
          {selection.kind === 'deleted-history' && (
            <p className='rounded-md bg-destructive/8 px-3 py-2 text-sm text-destructive'>
              原历史版本已删除，当前链接仍保留发布时的快照。请选择新的版本后再发布。
            </p>
          )}
        </div>

        <DialogFooter className='shrink-0'>
          <Button
            variant='outline'
            disabled={busy}
            onClick={closeVersionDialog}
          >
            取消
          </Button>
          <Button
            disabled={
              !renderedShare ||
              busy ||
              !isPublishableVersionSelection(selection)
            }
            onClick={handlePublish}
          >
            {busy && <Spinner data-icon='inline-start' />}
            {busy ? '正在更新…' : '更新此链接'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
