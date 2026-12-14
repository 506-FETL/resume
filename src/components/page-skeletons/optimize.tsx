import { BrainCircuit, ChevronDown } from 'lucide-react'
import { PageHeader, PageLayout } from '@/components/layout/page-layout'
import { ContentSkeleton, LoadingRegion } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useIsMobile } from '@/hooks/use-mobile'

export function OptimizeSummarySkeleton() {
  return (
    <LoadingRegion label='正在读取检测报告' className='min-w-0 py-6 sm:py-8'>
      <div className='grid min-w-0 items-center gap-6 sm:grid-cols-[11rem_minmax(0,1fr)] md:gap-10'>
        <div className='space-y-3'>
          <Skeleton className='h-12 w-24' />
          <Skeleton className='h-5 w-28' />
        </div>
        <div className='space-y-5'>
          <div className='space-y-2'>
            <Skeleton className='h-8 w-full sm:hidden' />
            <Skeleton className='h-8 w-3/4 sm:h-7' />
            <Skeleton className='h-7 w-full max-w-xl' />
          </div>
          <Skeleton className='h-8 w-36' />
        </div>
      </div>
    </LoadingRegion>
  )
}

export function OptimizeFindingsSkeleton() {
  return <ContentSkeleton label='正在读取检测报告' className='px-0' rows={3} />
}

export function OptimizeChecklistSkeleton() {
  return <ContentSkeleton label='正在读取修复清单' className='p-0' rows={2} />
}

export function OptimizeBasisSkeleton() {
  const isMobile = useIsMobile()

  return (
    <section className='min-w-0 border-t pt-6'>
      {isMobile ? (
        <Button
          disabled
          variant='ghost'
          className='h-auto w-full justify-between gap-3 px-0 py-2 hover:bg-transparent'
        >
          <span className='flex items-center gap-2 text-lg font-semibold'>
            <BrainCircuit
              aria-hidden
              className='size-4 text-muted-foreground'
            />
            评分依据
          </span>
          <ChevronDown aria-hidden className='size-4 shrink-0' />
        </Button>
      ) : (
        <h2 className='flex items-center gap-2 text-lg font-semibold tracking-tight'>
          <BrainCircuit aria-hidden className='size-4 text-muted-foreground' />
          评分依据
        </h2>
      )}
      {!isMobile && (
        <LoadingRegion label='正在读取评分依据' className='space-y-6 pt-5'>
          <div className='space-y-3'>
            <Skeleton className='h-5 w-36' />
            <Skeleton className='h-4 w-3/4 max-w-2xl' />
          </div>
          <div className='grid min-w-0 items-start gap-8 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:gap-10'>
            <div className='space-y-4'>
              <Skeleton className='h-4 w-24' />
              <Skeleton className='mx-auto size-48 max-w-full rounded-full' />
              <div className='grid grid-cols-2 gap-3'>
                {[0, 1, 2, 3, 4].map((item) => (
                  <Skeleton key={item} className='h-3 w-full' />
                ))}
              </div>
            </div>
            <div className='space-y-6'>
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className='space-y-3 border-b border-border/60 pb-5'
                >
                  <Skeleton className='h-5 w-32' />
                  <Skeleton className='h-3 w-full' />
                  <Skeleton className='h-3 w-4/5' />
                </div>
              ))}
            </div>
          </div>
        </LoadingRegion>
      )}
    </section>
  )
}

export function OptimizePageSkeleton() {
  return (
    <PageLayout aria-label='正在加载简历优化' aria-busy='true'>
      <PageHeader title='简历优化' />
      <div className='flex min-h-[45vh] flex-col items-center justify-center gap-6'>
        <Skeleton className='h-6 w-40' />
        <Skeleton className='h-9 w-28' />
      </div>
    </PageLayout>
  )
}
