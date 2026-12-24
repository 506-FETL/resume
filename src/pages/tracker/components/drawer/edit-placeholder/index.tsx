import type { ReactNode } from 'react'
import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import { FormSkeleton, LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'

export function EditPlaceholder({
  embedded,
  onCancel,
  children,
}: {
  embedded?: ViewMode
  onCancel: () => void
  children?: ReactNode
}) {
  return (
    <div className='@container flex h-full min-w-0 flex-col gap-4 overflow-hidden p-4 md:px-7'>
      <div className='flex shrink-0 items-center justify-end'>
        {embedded && <h3 className='mr-auto font-semibold'>编辑职位</h3>}
        <Button variant='ghost' size='sm' autoFocus onClick={onCancel}>
          取消
        </Button>
      </div>
      {children ||
        (embedded ? (
          <LoadingRegion label='正在加载职位编辑表单' className='space-y-5'>
            <Skeleton className='h-24 rounded-xl' />
            <Skeleton className='h-7 w-3/5' />
            <Skeleton className='h-4 w-2/5' />
            <div className='grid gap-6 border-t pt-6 @2xl:grid-cols-[2fr_1fr]'>
              <Skeleton className='h-32 @2xl:h-72' />
              <div className='space-y-5'>
                <Skeleton className='h-5 w-full' />
                <Skeleton className='h-5 w-4/5' />
                <Skeleton className='h-5 w-full' />
              </div>
            </div>
          </LoadingRegion>
        ) : (
          <FormSkeleton label='正在加载职位编辑表单' className='px-0' />
        ))}
    </div>
  )
}
