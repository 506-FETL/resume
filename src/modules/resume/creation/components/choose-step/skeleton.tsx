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
          className='flex min-h-18 items-center gap-3 rounded-xl border p-3 sm:min-h-32 sm:flex-col sm:items-start sm:p-4'
        >
          <Skeleton className='h-12 w-14 sm:h-16 sm:w-19' />
          <Skeleton className='h-5 w-24' />
        </div>
      ))}
    </LoadingRegion>
  )
}
