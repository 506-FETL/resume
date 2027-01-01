import type { EditAction } from '..'
import { PencilLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import ResumeFocusPreview from '@/modules/template/flows/preview/components/resume-focus-preview'
import type { ResumePreviewRequest } from '@/modules/template/flows/preview/preview-types'

export default function PreviewDialog({
  name,
  request,
  open,
  onOpenChange,
  edit,
}: {
  name: string
  request: ResumePreviewRequest
  open: boolean
  onOpenChange: (open: boolean) => void
  edit: EditAction
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='flex max-h-[92dvh] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl'>
        <div className='flex shrink-0 items-center gap-2 border-b py-3 pr-14 pl-4 sm:pl-6'>
          <DialogTitle
            className='mr-auto line-clamp-2 text-base [overflow-wrap:anywhere]'
            title={name}
          >
            {name}
          </DialogTitle>
          <DialogDescription className='sr-only'>
            简历首页预览
          </DialogDescription>
          <Button size='sm' disabled={edit.disabled} onClick={edit.run}>
            <PencilLine />
            {edit.label}
          </Button>
        </div>
        <div className='min-h-0 overflow-y-auto overscroll-contain bg-muted p-3 sm:p-7'>
          <ResumeFocusPreview {...request} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
