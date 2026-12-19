import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { choiceGrid } from './layout'

export function CreationChoicesSkeleton({
  hasResumes,
}: {
  hasResumes: boolean
}) {
  return (
    <LoadingRegion
      label='正在加载创建选项'
      className={`skeleton-group py-1 ${choiceGrid(hasResumes)}`}
    >
      {Array.from({ length: hasResumes ? 4 : 3 }, (_, i) => (
        <div
          key={i}
          className='flex min-h-21 items-center gap-3 rounded-xl border p-3 sm:min-h-39 sm:flex-col sm:items-start sm:p-4'
        >
          <Skeleton className='h-12 w-14 sm:h-16 sm:w-19' />
          <div className='w-full space-y-2'>
            <Skeleton className='h-4 w-24' />
            <Skeleton className='h-3 w-4/5' />
          </div>
        </div>
      ))}
    </LoadingRegion>
  )
}
