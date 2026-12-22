import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export const catalogGrid =
  'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

export default function CatalogSkeleton({ className }: { className?: string }) {
  return (
    <LoadingRegion
      label='正在加载模板列表'
      className={cn(catalogGrid, className)}
    >
      {Array.from({ length: 8 }, (_, index) => (
        <div
          key={index}
          aria-hidden
          className='skeleton-group min-w-0 overflow-hidden rounded-lg border'
        >
          <PaperSkeleton compact />
          <div className='border-t px-2.5 py-2.5'>
            <Skeleton className='h-3 w-2/3' />
          </div>
        </div>
      ))}
    </LoadingRegion>
  )
}
