import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  ChevronDown,
  CircleHelp,
  Flag,
  Kanban,
  List,
  ListFilter,
  ListChecks,
  Plus,
  Search,
} from 'lucide-react'
import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useIsMobile } from '@/hooks/use-mobile'
import { BOARD_COLUMNS } from '@/features/tracker/status'

export function TrackerAgendaSkeleton() {
  return (
    <div
      aria-hidden
      className='mb-4 flex shrink-0 items-center gap-3 rounded-xl border border-border/70 px-3 py-3 @min-[610px]/tracker:gap-5 @min-[610px]/tracker:px-5 [@media(max-height:610px)]:hidden'
    >
      <Skeleton className='h-12 w-11 shrink-0' />
      <span className='hidden shrink-0 border-r pr-5 text-sm font-semibold @min-[750px]/tracker:block'>
        跟进安排
      </span>
      <Skeleton className='h-4 w-36' />
    </div>
  )
}

export function TrackerContentSkeleton({
  viewMode = 'board',
}: {
  viewMode?: 'board' | 'list'
}) {
  const isMobile = useIsMobile()

  return (
    <LoadingRegion
      label='正在加载职位'
      className='flex min-h-0 min-w-0 flex-1 overflow-hidden'
    >
      {isMobile ? (
        <div className='skeleton-group w-full divide-y divide-border/60'>
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className='flex items-start gap-3 px-1 py-4'>
              <Skeleton className='size-10 shrink-0 rounded-xl' />
              <div className='min-w-0 flex-1 space-y-3'>
                <Skeleton className='h-5 w-3/4' />
                <Skeleton className='h-3 w-1/2' />
                <div className='flex gap-2'>
                  <Skeleton className='h-5 w-16' />
                  <Skeleton className='h-5 w-20' />
                </div>
              </div>
              <Skeleton className='size-8 shrink-0' />
            </div>
          ))}
        </div>
      ) : viewMode === 'list' ? (
        <div className='@container/jobs flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'>
          <div className='scrollbar-thin-subtle min-h-0 flex-1 overflow-auto'>
            <table className='w-full min-w-[420px] table-fixed text-sm'>
              <thead className='sticky top-0 z-10 bg-muted text-xs text-muted-foreground'>
                <tr>
                  <th className='w-[32%] px-3 py-2.5 text-left font-medium @min-[880px]/jobs:w-[26%]'>
                    职位与公司
                  </th>
                  <th className='hidden w-[14%] px-3 py-2.5 text-left font-medium @min-[880px]/jobs:table-cell'>
                    地点与薪资
                  </th>
                  <th className='w-[24%] px-3 py-2.5 text-left font-medium @min-[680px]/jobs:w-[20%] @min-[880px]/jobs:w-[16%]'>
                    当前阶段
                  </th>
                  <th className='hidden w-[24%] px-3 py-2.5 text-left font-medium @min-[680px]/jobs:table-cell @min-[880px]/jobs:w-[20%]'>
                    跟进安排
                  </th>
                  <th className='hidden w-[13%] px-3 py-2.5 text-left font-medium @min-[1100px]/jobs:table-cell'>
                    最近更新
                  </th>
                  <th className='w-16 px-3 py-2.5 text-right font-medium @min-[680px]/jobs:w-[18%]'>
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                {[0, 1, 2, 3].map((item) => (
                  <tr key={item} className='border-t border-border/60'>
                    <td className='px-4 py-4'>
                      <div className='flex min-w-0 items-center gap-2.5'>
                        <Skeleton className='size-9 shrink-0 rounded-lg' />
                        <div className='min-w-0 flex-1 space-y-2'>
                          <Skeleton className='h-4 w-4/5' />
                          <Skeleton className='h-3 w-3/5' />
                        </div>
                      </div>
                    </td>
                    <td className='hidden space-y-2 px-3 py-4 @min-[880px]/jobs:table-cell'>
                      <Skeleton className='h-4 w-3/4' />
                      <Skeleton className='h-3 w-full' />
                    </td>
                    <td className='space-y-2 px-3 py-4'>
                      <Skeleton className='h-5 w-16 max-w-full' />
                      <Skeleton className='h-3 w-12 max-w-full' />
                    </td>
                    <td className='hidden space-y-2 px-3 py-4 @min-[680px]/jobs:table-cell'>
                      <Skeleton className='h-4 w-3/4' />
                      <Skeleton className='h-3 w-full' />
                    </td>
                    <td className='hidden px-3 py-4 @min-[1100px]/jobs:table-cell'>
                      <Skeleton className='h-4 w-full' />
                    </td>
                    <td className='px-3 py-4'>
                      <Skeleton className='ml-auto size-8' />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className='flex w-full gap-3'>
          <div className='@container/board flex min-w-0 flex-1 gap-3 overflow-hidden pb-1'>
            {BOARD_COLUMNS.slice(0, 4).map((column) => (
              <div
                key={column.status}
                className='w-full min-w-0 shrink-0 rounded-xl bg-muted/65 px-2.5 @min-[436px]/board:w-[calc((100%-12px)/2)] @min-[792px]/board:w-[calc((100%-24px)/3)] @min-[1060px]/board:w-[calc((100%-36px)/4)]'
              >
                <div className='flex h-11 items-center gap-2 px-1.5'>
                  <Skeleton className='size-4' />
                  <span className='text-sm font-semibold'>{column.label}</span>
                  <Skeleton className='h-4 w-5' />
                </div>
                <Skeleton className='mb-[calc(0.625rem+1px)] h-8 w-full rounded-lg [@media(pointer:coarse)]:h-11' />
                <div className='skeleton-group space-y-1.5 rounded-[10px] border border-border/70 bg-card p-3'>
                  <Skeleton className='h-5 w-3/4' />
                  <div className='flex items-center gap-1.5'>
                    <Skeleton className='size-4.5 rounded-[5px]' />
                    <Skeleton className='h-3.5 w-1/3' />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className='w-11 shrink-0 rounded-xl bg-muted/65 pt-11 text-center text-sm text-muted-foreground'>
            <span className='[writing-mode:vertical-rl]'>已结束</span>
          </div>
        </div>
      )}
    </LoadingRegion>
  )
}

export function TrackerPageSkeleton() {
  const isMobile = useIsMobile()

  return (
    <PageLayout
      workspace
      className='gap-4 md:gap-6 [@media(max-height:500px)]:gap-2'
    >
      <header className='flex shrink-0 items-start justify-between gap-2 md:items-center'>
        <div className='min-w-0 gap-x-4 gap-y-1 md:flex md:flex-wrap md:items-center'>
          <PageTitle>求职跟进</PageTitle>
          <div className='flex items-center gap-1 text-xs text-muted-foreground'>
            {isMobile && (
              <>
                <span className='tabular-nums'>— 个职位</span>
                <span aria-hidden>·</span>
              </>
            )}
            <Button
              disabled
              variant='ghost'
              size='sm'
              className='h-8 gap-1 rounded-md px-1.5 text-xs text-muted-foreground sm:gap-1.5 sm:px-2'
            >
              响应率
              <Skeleton className='h-3.5 w-8' />
              <CircleHelp aria-hidden className='size-3.5!' />
            </Button>
          </div>
        </div>
        <div className='ml-auto flex items-center gap-2 @min-[640px]/workspace:gap-4'>
          {!isMobile && (
            <Tabs value='board'>
              <TabsList className='h-9 rounded-lg bg-muted/70 p-1'>
                <TabsTrigger disabled value='list'>
                  <List data-icon='inline-start' />
                  列表
                </TabsTrigger>
                <TabsTrigger disabled value='board'>
                  <Kanban data-icon='inline-start' />
                  看板
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
          <Button
            disabled
            className='h-10 shrink-0 rounded-xl px-3 md:h-9 md:rounded-lg'
          >
            <Plus data-icon='inline-start' />
            {isMobile ? '新增' : '新增职位'}
          </Button>
        </div>
      </header>
      <main
        aria-label='职位工作区'
        className='@container/tracker flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background'
      >
        <div className='mb-3 flex shrink-0 [@media(max-height:570px)]:max-h-[calc(100%-6rem)] [@media(max-height:570px)]:overflow-hidden flex-wrap items-center gap-x-4 gap-y-2'>
          {!isMobile && (
            <div className='flex h-9 items-center gap-4 @min-[800px]/tracker:gap-6'>
              {['全部职位', '已投递', '面试中', '已录用', '待跟进'].map(
                (label) => (
                  <div
                    key={label}
                    className='flex items-center gap-1.5 text-[13px] text-muted-foreground'
                  >
                    {label}
                    <Skeleton className='h-4 w-5' />
                  </div>
                ),
              )}
            </div>
          )}
          <div className='order-1 flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @min-[1080px]/tracker:order-none @min-[1080px]/tracker:ml-auto @min-[1080px]/tracker:w-auto'>
            <div className='flex min-w-0 basis-full items-center gap-2 md:max-w-md md:flex-[1_1_14rem] @min-[1080px]/tracker:w-[19rem] @min-[1080px]/tracker:flex-none'>
              <div className='relative min-w-0 flex-1'>
                <Search className='absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
                <Input
                  disabled
                  placeholder='搜索职位或公司'
                  aria-label='搜索职位'
                  className='h-10 rounded-lg pl-9 shadow-none md:h-9'
                />
              </div>
              {isMobile ? (
                <Button
                  disabled
                  variant='ghost'
                  size='icon'
                  className='size-11 shrink-0 rounded-xl'
                  aria-label='排序'
                >
                  <ArrowUpDown />
                </Button>
              ) : (
                <Button
                  disabled
                  variant='outline'
                  size='sm'
                  className='h-9 shrink-0 gap-1.5 rounded-lg px-2.5 shadow-none sm:px-3 @max-[590px]/tracker:px-2.5'
                >
                  <ListFilter className='size-4 @max-[590px]/tracker:hidden' />
                  全部阶段
                </Button>
              )}
            </div>
            {isMobile && (
              <div className='flex w-full items-center justify-between'>
                <Tabs value='all'>
                  <TabsList variant='line' className='h-11 gap-3'>
                    <TabsTrigger
                      disabled
                      className='h-11 flex-none gap-1.5 px-1'
                      value='all'
                    >
                      全部 —
                    </TabsTrigger>
                    <TabsTrigger
                      disabled
                      className='h-11 flex-none gap-1.5 px-1'
                      value='pending'
                    >
                      待跟进 —
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
                <Button
                  variant='ghost'
                  className='h-10 px-2 font-normal'
                  disabled
                >
                  全部阶段
                  <ChevronDown />
                </Button>
              </div>
            )}
            <Button
              disabled
              variant={isMobile ? 'ghost' : 'outline'}
              className='min-w-0 flex-1 justify-between shadow-none md:w-32 @min-[600px]/tracker:w-36 md:flex-none @min-[1080px]/tracker:w-[8.25rem]'
            >
              全部公司
              <ChevronDown />
            </Button>
            <TrackerActionSkeleton />
          </div>
          {!isMobile && (
            <div className='ml-auto flex border-l pl-2 @min-[1080px]/tracker:ml-0'>
              <Button
                disabled
                size='icon-sm'
                variant='ghost'
                aria-label='查看前面的阶段'
              >
                <ArrowLeft />
              </Button>
              <Button
                disabled
                size='icon-sm'
                variant='ghost'
                aria-label='查看后面的阶段'
              >
                <ArrowRight />
              </Button>
            </div>
          )}
        </div>
        <TrackerAgendaSkeleton />
        <TrackerContentSkeleton />
      </main>
    </PageLayout>
  )
}

function TrackerActionSkeleton() {
  return (
    <div className='ml-auto flex items-center'>
      {[
        { icon: Flag, label: '重点关注' },
        { icon: Archive, label: '归档职位' },
        { icon: ListChecks, label: '批量管理' },
      ].map(({ icon: Icon, label }) => (
        <Button
          key={label}
          disabled
          variant='ghost'
          size='icon'
          className='size-9 rounded-lg md:@min-[620px]/tracker:[@media(pointer:coarse)]:size-11'
          aria-label={label}
        >
          <Icon />
        </Button>
      ))}
    </div>
  )
}
