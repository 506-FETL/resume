import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import '@/features/history/layout.css'

export function HistoryVersionRowsSkeleton() {
  return (
    <LoadingRegion
      label='正在加载版本记录'
      className='skeleton-group flex min-w-0 flex-1 gap-8 overflow-hidden py-3'
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className='min-w-24 flex-1 space-y-3'>
          <Skeleton className='h-3 w-16' />
          <Skeleton className='h-4 w-full' />
        </div>
      ))}
    </LoadingRegion>
  )
}

export function HistoryTimelineSkeleton() {
  return (
    <div className='history-timeline'>
      <h2 className='flex h-9 items-center text-base font-semibold'>
        版本记录
      </h2>
      <HistoryVersionRowsSkeleton />
    </div>
  )
}

export function HistoryDetailSkeleton() {
  return (
    <LoadingRegion label='正在加载版本详情' className='history-stage'>
      <div className='history-story'>
        <div className='space-y-5'>
          <Skeleton className='h-14 w-40 bg-foreground/10' />
          <Skeleton className='h-4 w-2/3 bg-foreground/10' />
          <Skeleton className='h-9 w-28 bg-foreground/10' />
        </div>
      </div>
      <div className='history-folio'>
        <div className='history-paper'>
          <PaperSkeleton className='mx-auto max-w-[794px]' />
        </div>
      </div>
    </LoadingRegion>
  )
}

export function HistoryWorkspaceSkeleton() {
  return (
    <div className='history-workspace'>
      <div className='history-view'>
        <HistoryDetailSkeleton />
      </div>
      <HistoryTimelineSkeleton />
    </div>
  )
}

export function HistoryHeaderSkeleton() {
  return (
    <header className='history-heading'>
      <PageTitle>历史版本</PageTitle>
      <div className='history-save'>
        <Skeleton className='h-9 w-28' />
      </div>
      <div className='history-picker'>
        <Skeleton className='h-8 w-40 max-w-full' />
      </div>
    </header>
  )
}

export function HistoryPageSkeleton() {
  return (
    <PageLayout workspace className='overflow-hidden'>
      <HistoryHeaderSkeleton />
      <HistoryWorkspaceSkeleton />
    </PageLayout>
  )
}
