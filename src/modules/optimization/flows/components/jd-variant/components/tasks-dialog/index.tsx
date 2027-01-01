import useJdVariantStore, {
  type VariantTask,
} from '@/modules/optimization/store'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog'
import { ScrollArea } from '@/components/ui/scroll-area'

export interface DerivedJobsDialogProps {
  open: boolean
  returnFocusTo?: HTMLElement | null
  onOpenChange: (next: boolean) => void
  onShowProgress: (task: VariantTask) => void
}

export function DerivedJobsDialog({
  open,
  returnFocusTo,
  onOpenChange,
  onShowProgress,
}: DerivedJobsDialogProps) {
  const tasks = useJdVariantStore((s) => s.tasks)

  return (
    <ResponsiveDialog
      returnFocusTo={returnFocusTo}
      open={open}
      onOpenChange={onOpenChange}
      contentClassName='max-h-[min(80dvh,40rem)] sm:max-w-xl'
    >
      <ResponsiveDialogContent className='min-h-0 overflow-hidden'>
        <ResponsiveDialogHeader className='shrink-0 border-b px-5 py-5 text-left sm:px-6'>
          <ResponsiveDialogTitle>岗位版本任务</ResponsiveDialogTitle>
          <ResponsiveDialogDescription className='sr-only'>
            查看当前页面的生成进度和结果，或重试失败的任务。
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ScrollArea className='min-h-0'>
          <ul className='divide-y px-5 sm:px-6'>
            {Object.values(tasks).map((task) => (
              <li
                key={task.parentResumeId}
                className='flex items-center gap-3 py-4'
              >
                <Badge variant='secondary'>
                  {
                    {
                      idle: '待生成',
                      parsing: '正在分析',
                      rewriting: '正在改写',
                      error: '生成失败',
                      aborted: '已取消',
                      success: '已完成',
                    }[task.phase]
                  }
                </Badge>
                <span className='line-clamp-2 flex-1 text-sm'>
                  {task.submittedJd}
                </span>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => {
                    onOpenChange(false)
                    onShowProgress(task)
                  }}
                >
                  查看详情
                </Button>
              </li>
            ))}
          </ul>
        </ScrollArea>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  )
}
