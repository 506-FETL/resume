import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

export function CreationChoicesSkeleton() {
  return (
    <LoadingRegion label='正在加载创建选项' className='space-y-3 py-1'>
      {[1, 2, 3].map((row) => (
        <div
          key={row}
          className='flex items-center gap-3 rounded-lg border p-4'
        >
          <Skeleton className='size-5 shrink-0' />
          <div className='flex-1 space-y-2'>
            <Skeleton className='h-4 w-26' />
            <Skeleton className='h-3 w-3/5' />
          </div>
          <Skeleton className='size-4' />
        </div>
      ))}
    </LoadingRegion>
  )
}
