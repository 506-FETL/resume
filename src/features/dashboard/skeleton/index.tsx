import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

export function TodoSkeleton() {
  return (
    <LoadingRegion label='正在加载待办' className='skeleton-group'>
      {[0, 1].map((key) => (
        <div key={key} className='flex h-14 items-center gap-3 border-b'>
          <Skeleton className='size-4' />
          <Skeleton className='h-4 w-2/5' />
          <Skeleton className='ml-auto h-4 w-10' />
        </div>
      ))}
    </LoadingRegion>
  )
}

export function StatSkeleton({ title }: { title: string }) {
  return (
    <LoadingRegion label={`正在加载${title}`} className='min-w-0'>
      <Skeleton className='h-8 w-10' />
      <p className='mt-1 text-[13px] text-muted-foreground'>{title}</p>
    </LoadingRegion>
  )
}

export function RecentResumesSkeleton() {
  return (
    <LoadingRegion label='正在加载最近简历' className='resume-spread'>
      {[0, 1].map((item) => (
        <div key={item} className='skeleton-group flex min-w-0 flex-col gap-3'>
          <div className='desk-mount'>
            <div className='desk-paper'>
              <PaperSkeleton compact />
            </div>
          </div>
          <div>
            <Skeleton className='h-6 w-2/3' />
            <Skeleton className='mt-1 h-4 w-1/2' />
          </div>
          <div className='flex gap-2'>
            <Skeleton className='h-8 w-2/5' />
            <Skeleton className='h-8 w-1/3' />
          </div>
        </div>
      ))}
    </LoadingRegion>
  )
}

export function TimelineSkeleton() {
  return (
    <LoadingRegion label='正在加载动态' className='skeleton-group'>
      {[0, 1, 2].map((item) => (
        <div key={item} className='flex h-11 items-center gap-3'>
          <Skeleton className='size-4' />
          <Skeleton className='h-4 w-3/5' />
          <Skeleton className='ml-auto h-3 w-10' />
        </div>
      ))}
    </LoadingRegion>
  )
}
