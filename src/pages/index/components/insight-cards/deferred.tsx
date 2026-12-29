import type { DashboardResources } from '../../insights'
import { createDeferredComponent } from '@/components/deferred-content'
import {
  DashboardChartSkeleton,
  DashboardPriorityContentSkeleton,
} from '@/app/page-skeletons/dashboard'
import { ActivitySkeleton } from '@/modules/workspace/dashboard/skeleton'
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
  <ActivitySkeleton />,
  options,
)

const Priorities = createDeferredComponent(
  jobPanels.JobPriorities,
  '求职提醒',
  <DashboardPriorityContentSkeleton />,
  options,
)

const TrendCard = createDeferredComponent(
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

export function JobPriorities({
  resource,
}: {
  resource: DashboardResources['jobs']
}) {
  if (!resource.hasLoaded)
    return resource.error ? null : <DashboardPriorityContentSkeleton />

  return <Priorities resource={resource} />
}

export function AtsTrendCard(props: React.ComponentProps<typeof TrendCard>) {
  return props.loading ? chartSkeleton : <TrendCard {...props} />
}
