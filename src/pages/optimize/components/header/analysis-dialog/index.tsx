import { X } from 'lucide-react'
import { createDeferredComponent } from '@/components/deferred-content'
import { Button } from '@/components/ui/button'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog'

const AnalysisProgress = createDeferredComponent(
  () => import('./progress'),
  '分析进度',
)

interface AnalysisDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AnalysisDialog({ open, onOpenChange }: AnalysisDialogProps) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      contentClassName='h-[min(85dvh,760px)] gap-0 sm:max-w-2xl'
    >
      <ResponsiveDialogContent className='min-h-0 flex-col overflow-hidden p-0'>
        <ResponsiveDialogHeader className='px-6 pt-6 pb-2 shrink-0 border-b'>
          <div className='flex items-center justify-between gap-3'>
            <ResponsiveDialogTitle>ATS 分析过程</ResponsiveDialogTitle>
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              className='md:hidden'
              aria-label='关闭分析过程'
              onClick={() => onOpenChange(false)}
            >
              <X />
            </Button>
          </div>
          <ResponsiveDialogDescription className='sr-only'>
            查看当前简历的检测进度和结果。
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <AnalysisProgress />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
