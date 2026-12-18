import { createDeferredComponent } from '@/components/deferred-content'
import {
  DashboardChartSkeleton,
  DashboardPriorityContentSkeleton,
} from '@/components/page-skeletons/dashboard'
import { Skeleton } from '@/components/ui/skeleton'
import { jobPanels } from '../../store'

const options = { wrapFallback: false, revealOnLoad: true }

const chartSkeleton = (
  <div className='min-w-0 pt-3'>
    <DashboardChartSkeleton />
  </div>
)

export const ActivityChart = createDeferredComponent(
  jobPanels.ActivityChart,
  '本周活跃度',
  <Skeleton className='h-24 w-full' />,
  options,
)

export const JobPriorities = createDeferredComponent(
  jobPanels.JobPriorities,
  '求职提醒',
  <DashboardPriorityContentSkeleton />,
  options,
)

export const AtsTrendCard = createDeferredComponent(
  jobPanels.AtsTrendCard,
  'ATS 分数趋势',
  chartSkeleton,
  options,
)

export const FunnelCard = createDeferredComponent(
  jobPanels.FunnelCard,
  '岗位分布',
  chartSkeleton,
  options,
)
