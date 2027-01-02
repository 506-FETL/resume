import type { Ref } from 'react'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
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

interface JobConfirmationProps {
  job: Pick<JobApplication, 'company' | 'position'>
  action: 'delete' | 'offer' | 'rejected'
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
  cancelRef?: Ref<HTMLButtonElement>
  onOpenAutoFocus?: (event: Event) => void
  onCloseAutoFocus?: (event: Event) => void
}

export function JobConfirmation({
  job,
  action,
  open,
  onOpenChange,
  onConfirm,
  cancelRef,
  onOpenAutoFocus,
  onCloseAutoFocus,
}: JobConfirmationProps) {
  const deleting = action === 'delete'

  const label = deleting
    ? '删除职位'
    : action === 'offer'
      ? '标记为已录用'
      : '结束流程'

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        size='sm'
        className='max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto wrap-anywhere'
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{label}？</AlertDialogTitle>
          <AlertDialogDescription>
            {deleting
              ? `「${job.company} · ${job.position}」及其投递记录、原件和历次更正文件将永久删除，无法恢复。`
              : `${job.company} · ${job.position}`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancelRef}>取消</AlertDialogCancel>
          <AlertDialogAction
            variant={deleting ? 'destructive' : 'default'}
            onClick={onConfirm}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
