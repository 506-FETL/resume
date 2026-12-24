import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

export function TodoSkeleton() {
  return (
    <LoadingRegion label='正在加载待办' className='skeleton-group'>
      {[0, 1].map((key) => (
        <div
          key={key}
          className='flex h-[57px] items-center gap-3 border-b px-1'
        >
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

function DesktopResumesSkeleton() {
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
            <div className='flex h-6 items-center gap-2'>
              <Skeleton className='h-5 w-2/5' />
              <Skeleton className='h-4 w-10 rounded-full' />
            </div>
            <Skeleton className='mt-1 h-4 w-1/2' />
          </div>
          <div className='mt-auto flex items-center gap-1'>
            <Skeleton className='desk-edit h-8 w-24 max-w-[62%]' />
            <Skeleton className='desk-export h-8 w-24' />
          </div>
        </div>
      ))}
    </LoadingRegion>
  )
}

export function RecentResumesSkeleton() {
  const mobile = useIsMobile()

  if (!mobile) return <DesktopResumesSkeleton />

  return (
    <LoadingRegion label='正在加载最近简历' className='recent-list'>
      {[0, 1].map((item) => (
        <div key={item} className='recent-row skeleton-group'>
          <Skeleton className='recent-icon' />
          <div className='min-w-0 flex-1'>
            <Skeleton className='h-5 w-3/5 max-w-40' />
            <Skeleton className='mt-2 h-3 w-16' />
          </div>
          <Skeleton className='h-9 w-20 @md/recent:w-24' />
          <Skeleton className='size-9 @md/recent:w-24' />
        </div>
      ))}
    </LoadingRegion>
  )
}

export function ActivitySkeleton() {
  return (
    <LoadingRegion
      label='正在加载本周活跃度'
      className='skeleton-group flex min-h-24 grow justify-between'
    >
      {Array.from({ length: 7 }, (_, day) => (
        <div
          key={day}
          className='flex w-[12%] max-w-12 flex-col items-center gap-2 py-2'
        >
          <Skeleton className='w-4/5 max-w-9 grow rounded-sm [mask-image:repeating-linear-gradient(to_bottom,black_0_calc(20%_-_3px),transparent_calc(20%_-_3px)_20%)]' />
          <Skeleton className='my-0.5 size-3' />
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
