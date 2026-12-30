import {
  CalendarDays,
  ChartNoAxesCombined,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import {
  BOARD_COLUMN_GAP,
  BOARD_COLUMN_WIDTH,
  TRACKER_LAYOUT,
  TRACKER_HEADER,
  TRACKER_ADD_BUTTON,
} from '@/flows/tracker/layout'
import { ViewToggle } from '@/flows/tracker/components/view-toggle'
import { cn } from '@/lib/utils'
import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { BOARD_COLUMNS } from '@/modules/tracker/ui/status'

export function TrackerAgendaSkeleton() {
  return (
    <div
      aria-hidden
      className='mb-4 flex shrink-0 items-center gap-3 rounded-xl border border-border/70 px-3 py-3 [@media(max-height:610px)]:hidden'
    >
      <Skeleton className='h-12 w-11 shrink-0' />
      <Skeleton className='h-4 w-36' />
    </div>
  )
}

export function TrackerContentSkeleton({
  viewMode = 'board',
}: {
  viewMode?: 'board' | 'list'
}) {
  const mobile = useIsMobile()

  return (
    <LoadingRegion
      label='正在加载职位'
      className='flex min-h-0 min-w-0 flex-1 overflow-hidden'
    >
      {mobile || viewMode === 'list' ? (
        <div
          className={cn('skeleton-group w-full py-3', mobile ? 'px-4' : 'pr-6')}
        >
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className='flex h-[73px] items-center gap-3 border-b border-border/60'
            >
              <Skeleton className='size-7 shrink-0 rounded-lg' />
              <div className='flex-1 space-y-2'>
                <Skeleton className='h-4 w-3/4' />
                <Skeleton className='h-3 w-1/2' />
              </div>
              <Skeleton className='h-3 w-10' />
            </div>
          ))}
        </div>
      ) : (
        <div className='@container/board min-w-0 flex-1 pt-6 pr-(--tracker-board-inset)'>
          <div className={cn('flex min-w-0', BOARD_COLUMN_GAP)}>
            {BOARD_COLUMNS.map(({ label, status }) => (
              <div key={status} className={BOARD_COLUMN_WIDTH}>
                <div className='flex h-12 items-center gap-2 border-b pl-1'>
                  <Skeleton className='size-4' />
                  <span className='text-sm font-semibold'>{label}</span>
                  <Skeleton className='h-4 w-4' />
                  <Plus className='ml-auto mr-8 size-4 text-muted-foreground' />
                </div>
                <div className='mt-3.5 space-y-3 rounded-[10px] border bg-card p-[17px]'>
                  <Skeleton className='h-5 w-3/4' />
                  <div className='flex items-center gap-2'>
                    <Skeleton className='size-5' />
                    <Skeleton className='h-3 w-1/3' />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </LoadingRegion>
  )
}

export function TrackerPageSkeleton() {
  const mobile = useIsMobile()

  return (
    <PageLayout workspace className={mobile ? 'gap-4' : TRACKER_LAYOUT}>
      {mobile ? (
        <header className='flex shrink-0 items-start justify-between'>
          <div>
            <PageTitle>求职跟进</PageTitle>
            <Skeleton className='mt-1 h-4 w-36' />
          </div>
          <Button disabled className='h-10 rounded-xl px-3'>
            <Plus />
            新增
          </Button>
        </header>
      ) : (
        <header className='@container/actions shrink-0'>
          <div className={TRACKER_HEADER}>
            <PageTitle className='shrink-0'>求职跟进</PageTitle>
            <ViewToggle viewMode='board' />
            <div className='ml-auto flex items-center gap-1 @min-[43rem]/actions:gap-3'>
              <Button variant='ghost' disabled className='px-2'>
                <CalendarDays />
                <span className='hidden @min-[43rem]/actions:inline'>日程</span>
              </Button>
              <Button variant='ghost' disabled className='px-2'>
                <ChartNoAxesCombined />
                <span className='hidden @min-[47rem]/actions:inline'>
                  投递统计
                </span>
              </Button>
              <Button disabled className={TRACKER_ADD_BUTTON}>
                <Plus />
                <span className='hidden @min-[38rem]/actions:inline'>
                  新增职位
                </span>
              </Button>
            </div>
          </div>
        </header>
      )}
      <main
        aria-label='职位工作区'
        className='@container/tracker flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
      >
        <div className='flex shrink-0 items-center gap-4'>
          <div
            className={cn(
              'flex w-full items-center gap-2 rounded-lg border px-3 text-sm text-muted-foreground',
              mobile ? 'h-10' : 'h-9 max-w-[268px]',
            )}
          >
            <Search className='size-4' />
            搜索职位或公司
            <SlidersHorizontal className='ml-auto size-4' />
            筛选
          </div>
          {!mobile && (
            <>
              <span className='shrink-0 text-[13px] font-semibold'>
                全部职位
              </span>
              <Skeleton className='ml-auto h-5 w-48' />
            </>
          )}
        </div>
        {mobile && (
          <>
            <div className='my-3 flex justify-between px-3 text-sm'>
              <span>全部</span>
              <span>待跟进</span>
              <span>已关注</span>
              <span>已归档</span>
            </div>
            <TrackerAgendaSkeleton />
          </>
        )}
        <TrackerContentSkeleton />
      </main>
    </PageLayout>
  )
}
