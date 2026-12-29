import { Fragment, type ReactNode } from 'react'
import { PageLayout } from '@/components/layout/page-layout'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DashboardLayout,
  RecentHeading,
  TodayHeading,
  QuickLinks,
} from '@/modules/workspace/dashboard/layout'
import {
  ActivitySkeleton,
  RecentResumesSkeleton,
  StatSkeleton,
  TimelineSkeleton,
  TodoSkeleton,
} from '@/modules/workspace/dashboard/skeleton'

export function DashboardPriorityContentSkeleton() {
  return (
    <LoadingRegion
      label='正在加载求职提醒'
      className='skeleton-group -mt-3 flex h-10 items-center justify-between'
    >
      <Skeleton className='h-4 w-20' />
      <Skeleton className='h-4 w-1/4' />
    </LoadingRegion>
  )
}

export function DashboardChartSkeleton() {
  return (
    <LoadingRegion label='正在加载图表' className='workspace-plot w-full py-2'>
      <Skeleton className='h-full w-full rounded-sm' />
    </LoadingRegion>
  )
}

export function DashboardPageSkeleton({
  guest = false,
  contentOnly = false,
  pendingStatus,
}: {
  pendingStatus?: ReactNode
  guest?: boolean
  contentOnly?: boolean
}) {
  const Wrapper = contentOnly ? Fragment : PageLayout

  return (
    <Wrapper>
      <DashboardLayout
        recent={
          <section className='relative flex min-w-0 flex-col gap-5'>
            <RecentHeading />
            <RecentResumesSkeleton />
            {pendingStatus}
          </section>
        }
        agenda={
          !guest && (
            <>
              <div>
                <TodayHeading />
                <div className='mt-3'>
                  <TodoSkeleton />
                </div>
              </div>
              <DashboardPriorityContentSkeleton />
              <div className='mt-auto flex max-h-36 min-w-0 grow flex-col'>
                <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
                  <h2 className='text-base font-semibold'>本周活跃度</h2>
                  <Skeleton className='h-4 w-36' />
                </div>
                <ActivitySkeleton />
              </div>
            </>
          )
        }
        overview={
          !guest && (
            <section className='border-y py-5'>
              <div className='mb-4 flex h-8 items-center justify-between'>
                <h2 className='text-lg font-semibold'>求职概况</h2>
                <Skeleton className='h-4 w-20' />
              </div>
              <div className='workspace-totals'>
                <div className='workspace-average flex min-w-0 items-center gap-3 sm:gap-4'>
                  <Skeleton className='size-14 shrink-0 rounded-full sm:size-20' />
                  <div className='text-xs font-medium sm:text-[15px]'>
                    平均 ATS 分
                    <Skeleton className='mt-1 h-4 w-14' />
                  </div>
                </div>
                {['已投递', '面试中', '收到 Offer'].map((title) => (
                  <StatSkeleton key={title} title={title} />
                ))}
              </div>
            </section>
          )
        }
        charts={
          !guest && (
            <>
              <div className='mb-5 flex h-9 items-center gap-6 border-b text-sm font-medium'>
                ATS 分数趋势
                <span className='text-muted-foreground'>岗位分布</span>
              </div>
              <DashboardChartSkeleton />
            </>
          )
        }
        events={
          <>
            <h2 className='mb-2 flex h-9 items-center text-lg font-semibold'>
              最近动态
            </h2>
            <TimelineSkeleton />
            <QuickLinks>
              {['职业档案', '求职看板', '简历模板', '简历优化'].map((title) => (
                <span
                  key={title}
                  className='flex h-9 items-center gap-2 text-sm text-muted-foreground'
                >
                  <Skeleton className='size-4' />
                  {title}
                </span>
              ))}
            </QuickLinks>
          </>
        }
      />
    </Wrapper>
  )
}
