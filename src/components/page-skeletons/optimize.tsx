import { PageHeader, PageLayout } from '@/components/layout/page-layout'
import { ContentSkeleton, LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'

export function OptimizeSummarySkeleton() {
  return (
    <LoadingRegion
      label='正在读取检测报告'
      className='flex min-h-36 items-center gap-6 rounded-xl border p-5'
    >
      <Skeleton className='size-20 shrink-0 rounded-full sm:size-24' />
      <div className='flex-1 space-y-3'>
        <Skeleton className='h-4 w-24' />
        <Skeleton className='h-5 w-4/5' />
        <Skeleton className='h-4 w-1/2' />
      </div>
      <div className='hidden w-[32%] space-y-4 md:block'>
        {[0, 1, 2, 3, 4].map((row) => (
          <Skeleton key={row} className='h-1.5 w-full' />
        ))}
      </div>
    </LoadingRegion>
  )
}

export function OptimizeFindingsSkeleton() {
  return <ContentSkeleton label='正在读取检测报告' className='px-0' rows={3} />
}

export function OptimizeReportSkeleton() {
  return (
    <>
      <OptimizeSummarySkeleton />
      <div className='flex items-center justify-between gap-4'>
        <Skeleton className='h-6 w-24' />
        <Skeleton className='h-8 w-1/2' />
      </div>
      <div className='grid min-w-0 divide-y rounded-xl border lg:grid-cols-[55%_45%] lg:divide-x lg:divide-y-0'>
        <ContentSkeleton
          label='正在读取简历原文'
          className='hidden min-h-80 p-6 lg:block'
          rows={6}
        />
        <OptimizeFindingsSkeleton />
      </div>
    </>
  )
}

export function OptimizePageSkeleton() {
  return (
    <PageLayout
      aria-label='正在加载简历优化'
      aria-busy='true'
      className='gap-5 sm:py-6'
    >
      <PageHeader
        title='简历优化'
        actions={<Skeleton className='h-8 w-24' />}
      />
      <OptimizeReportSkeleton />
    </PageLayout>
  )
}
