import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

export function ExportSummarySkeleton() {
  return (
    <LoadingRegion
      label='正在加载导出检查摘要'
      className='space-y-2 border-t pt-4'
    >
      <Skeleton className='h-5 w-40' />
      <Skeleton className='h-4 w-full' />
      <Skeleton className='h-8 w-32' />
    </LoadingRegion>
  )
}
