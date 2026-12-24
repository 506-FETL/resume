import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import '@/modules/resume/ui/history/layout.css'

export function HistoryVersionRowsSkeleton() {
  return (
    <LoadingRegion
      label='正在加载版本记录'
      className='history-rail skeleton-group overflow-hidden!'
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className='history-stop'>
          <Skeleton className='h-3 w-16' />
          <Skeleton className='h-4 w-3/4' />
        </div>
      ))}
    </LoadingRegion>
  )
}

export function HistoryTimelineSkeleton() {
  return (
    <div className='history-timeline'>
      <div className='flex min-h-9 items-center gap-2'>
        <h2 className='text-base font-semibold'>版本记录</h2>
        <Skeleton className='h-3 w-10' />
        <div className='skeleton-group ml-auto flex items-center gap-2'>
          <Skeleton className='h-7 w-16' />
          <Skeleton className='size-7' />
          <Skeleton className='size-7' />
        </div>
      </div>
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
