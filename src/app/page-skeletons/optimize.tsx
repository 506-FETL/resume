import { PageTitle, PageLayout } from '@/components/layout/page-layout'
import { ContentSkeleton, LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { optimizeLayout } from '@/modules/optimization/ui/workspace/layout'
import { cn } from '@/lib/utils'

export function OptimizeHeaderSkeleton() {
  return (
    <header className={optimizeLayout.header}>
      <PageTitle>简历优化</PageTitle>
      <div className={optimizeLayout.picker}>
        <Skeleton className='h-8 w-40 max-w-full' />
      </div>
      <Skeleton className='ml-auto h-8 w-32' />
    </header>
  )
}

export function OptimizeSummarySkeleton() {
  return (
    <LoadingRegion label='正在读取检测报告' className={optimizeLayout.summary}>
      <div className={cn('skeleton-group', optimizeLayout.grid)}>
        <div className='flex min-w-0 items-center gap-4 sm:gap-6'>
          <Skeleton className='size-18 shrink-0 rounded-full sm:size-24' />
          <div className='min-w-0 flex-1 space-y-2'>
            <Skeleton className='h-4 w-20' />
            <Skeleton className='h-6 w-3/4' />
            <Skeleton className='h-4 w-1/2' />
          </div>
        </div>
        <div className='hidden min-w-0 gap-y-1.5 @min-[52rem]:grid'>
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className='flex h-4 items-center gap-4'>
              <Skeleton className='h-3 w-16' />
              <Skeleton className='h-1.5 flex-1' />
              <Skeleton className='h-3 w-10' />
            </div>
          ))}
        </div>
        <div className={optimizeLayout.progress}>
          <div className='min-w-0 flex-1 space-y-2.5'>
            <Skeleton className='h-5 w-2/3' />
            <Skeleton className='h-2 w-full' />
          </div>
          <Skeleton className='h-8 w-24 @min-[38rem]:w-full' />
        </div>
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
      <section className='min-w-0 space-y-2'>
        <div className='flex flex-wrap items-center justify-between gap-x-3'>
          <h2 className='hidden text-lg font-semibold tracking-tight lg:block'>
            对照修改
          </h2>
          <div className='skeleton-group @container w-full min-w-0 lg:w-[37rem]'>
            <div className='grid grid-cols-3 gap-1 @[36rem]:flex @[36rem]:justify-end'>
              {[0, 1, 2].map((key) => (
                <div
                  key={key}
                  className='flex h-[50px] flex-col items-center justify-center gap-1 @[36rem]:h-9 @[36rem]:w-28 @[36rem]:flex-row @[36rem]:gap-2'
                >
                  <Skeleton className='size-4' />
                  <Skeleton className='h-3 w-14' />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className='min-w-0 overflow-hidden rounded-xl border bg-card'>
          <div className='skeleton-group grid grid-cols-3 justify-items-center border-b px-2 pt-1 lg:hidden'>
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className='my-3.5 h-4 w-3/5' />
            ))}
          </div>
          <div className={cn(optimizeLayout.analysis, optimizeLayout.height)}>
            <div className='hidden min-h-0 flex-col overflow-hidden border-r lg:flex'>
              <div className='flex min-h-14 items-center justify-between border-b px-5'>
                <Skeleton className='h-4 w-24' />
                <Skeleton className='h-7 w-20' />
              </div>
              <div className='grow bg-muted/60 p-5'>
                <ContentSkeleton
                  label='正在读取简历原文'
                  className='rounded-sm bg-background p-7'
                  rows={6}
                />
              </div>
            </div>
            <div className='overflow-hidden'>
              <div className='hidden min-h-14 items-center justify-between border-b px-5 lg:flex'>
                <Skeleton className='h-4 w-24' />
                <Skeleton className='h-8 w-36' />
              </div>
              <div className='px-4 sm:px-5'>
                <OptimizeFindingsSkeleton />
              </div>
            </div>
          </div>
        </div>
      </section>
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
      <OptimizeHeaderSkeleton />
      <OptimizeReportSkeleton />
    </PageLayout>
  )
}
