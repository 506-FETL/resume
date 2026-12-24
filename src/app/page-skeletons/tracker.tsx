import { Kanban, List, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useLayoutEffect, useState } from 'react'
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
        <div className='skeleton-group w-full px-4 py-3'>
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className='flex h-[83px] items-center gap-3 border-b border-border/60'
            >
              <Skeleton className='size-9 shrink-0 rounded-[9px]' />
              <div className='flex-1 space-y-2'>
                <Skeleton className='h-4 w-3/4' />
                <Skeleton className='h-3 w-1/2' />
              </div>
              <Skeleton className='h-3 w-10' />
            </div>
          ))}
        </div>
      ) : (
        <div className='flex min-w-0 flex-1 gap-3 bg-background px-3 pt-5 @min-[760px]/tracker:px-6'>
          <div className='@container/board flex min-w-0 flex-1 gap-2.5 overflow-hidden'>
            {BOARD_COLUMNS.slice(0, 4).map(({ label, status }) => (
              <div
                key={status}
                className='min-w-0 w-full shrink-0 @min-[460px]/board:w-[calc((100%-10px)/2)] @min-[770px]/board:w-[calc((100%-20px)/3)] @min-[1070px]/board:w-[calc((100%-30px)/4)]'
              >
                <div className='flex h-14 items-center gap-2 pl-2'>
                  <Skeleton className='size-4 rounded-full' />
                  <span className='font-semibold'>{label}</span>
                  <Skeleton className='h-4 w-4' />
                  <Plus className='ml-auto mr-9 size-5 text-muted-foreground' />
                </div>
                <div className='mx-1 mt-1 rounded-[14px] border border-border/70 bg-card'>
                  <Skeleton className='mx-2 mt-2 aspect-[4.5] rounded-[10px]' />
                  <div className='space-y-2.5 p-[18px]'>
                    <Skeleton className='h-5 w-3/4' />
                    <div className='flex items-center gap-2'>
                      <Skeleton className='size-5 rounded-[5px]' />
                      <Skeleton className='h-4 w-1/3' />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className='w-11 rounded-xl bg-muted/65 pt-11 text-center text-sm text-muted-foreground'>
            <span className='[writing-mode:vertical-rl]'>已结束</span>
          </div>
        </div>
      )}
    </LoadingRegion>
  )
}

export function TrackerPageSkeleton() {
  const mobile = useIsMobile()
  const [host, setHost] = useState<HTMLElement | null>(null)

  useLayoutEffect(() => {
    setHost(mobile ? null : document.getElementById('tracker-page-header'))
  }, [mobile])

  const header = (
    <div className='flex h-[60px] items-center gap-5'>
      <PageTitle className='shrink-0 sm:text-2xl'>求职跟进</PageTitle>
      {!mobile && (
        <div className='hidden items-center gap-3 rounded-lg bg-muted px-4 py-2 text-sm @min-[30rem]/actions:flex'>
          <List className='size-4' />
          列表
          <Kanban className='size-4' />
          看板
        </div>
      )}
      <Button disabled className='ml-auto h-10 rounded-[10px]'>
        <Plus />
        {mobile ? '新增' : '新增职位'}
      </Button>
    </div>
  )

  return (
    <PageLayout
      workspace
      className={
        mobile
          ? 'gap-4'
          : 'max-w-none gap-0 p-0 sm:p-0 lg:px-0 [@media(max-height:500px)]:py-0'
      }
    >
      {host ? createPortal(header, host) : header}
      <main
        aria-label='职位工作区'
        className='@container/tracker flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
      >
        <div className='flex min-h-[73px] items-center gap-5 border-b px-4 @min-[760px]/tracker:px-7'>
          <div className='flex h-10 w-full max-w-[324px] items-center gap-2 rounded-[10px] border px-3 text-sm text-muted-foreground'>
            <Search className='size-4' />
            搜索职位或公司
            <SlidersHorizontal className='ml-auto size-4' />
            筛选
          </div>
          {!mobile && (
            <>
              <span className='shrink-0 text-sm font-semibold'>全部职位</span>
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
