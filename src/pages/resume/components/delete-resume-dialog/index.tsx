import type { ResumeItem } from '@/modules/resume/library/store/items/item'
import type { ResumeDeletionTarget } from '@/modules/resume/contracts/deletion'
import { useDeletionConfirmation } from '../../hooks/use-deletion-confirmation'
import { useRef } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface DeleteResumeDialogProps {
  resume: ResumeItem
  resumeName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (targets: ResumeDeletionTarget[]) => void
  onDeletedClose?: () => void
}

export default function DeleteResumeDialog({
  resumeName,
  resume,
  open,
  onOpenChange,
  onConfirm,
  onDeletedClose,
}: DeleteResumeDialogProps) {
  const confirmedRef = useRef(false)

  const { targets, consequence, failed, retry } = useDeletionConfirmation(
    open,
    resume,
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className='max-h-[calc(100dvh-2rem)] overflow-y-auto'
        onOpenAutoFocus={() => {
          confirmedRef.current = false
        }}
        onCloseAutoFocus={(event) => {
          if (!confirmedRef.current || !onDeletedClose) return

          event.preventDefault()
          onDeletedClose()
        }}
      >
        <DialogHeader>
          <DialogTitle>删除这份简历？</DialogTitle>
          <DialogDescription>
            <Badge
              variant='secondary'
              className='max-w-full whitespace-normal wrap-anywhere'
            >
              {resumeName}
            </Badge>
            {resume.isOffline
              ? ' 将从此浏览器删除。删除后可在提示中撤销。'
              : ` 的所有数据将永久删除，无法恢复。${consequence}`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant={failed ? 'outline' : 'destructive'}
            disabled={!targets && !failed}
            onClick={() => {
              if (!targets) return retry()

              confirmedRef.current = true
              onConfirm(targets)
            }}
          >
            {failed ? '重新核对' : '删除'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
