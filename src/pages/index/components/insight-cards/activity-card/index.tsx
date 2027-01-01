import { ActivitySkeleton } from '@/modules/workspace/dashboard/skeleton'
import { AnimatedContent } from '@/components/motion/animated-content'
import type { ActivityDay, DashboardResources } from '../../../insights'
import { ActivityChart } from '../deferred'

export function ActivityCard({
  activity,
  loading,
  edits,
  jobs,
}: {
  activity: ActivityDay[]
  loading: boolean
  edits: DashboardResources['weeklyEdits']
  jobs: DashboardResources['jobs']
}) {
  const totalEdits = activity.reduce((sum, day) => sum + (day.edits ?? 0), 0)

  const totalApplies = activity.reduce(
    (sum, day) => sum + (day.applies ?? 0),
    0,
  )

  const editsReady = activity.some((day) => day.edits !== null)
  const jobsReady = activity.some((day) => day.applies !== null)
  const loaded = editsReady || jobsReady

  return (
    <section
      aria-label='本周活跃度'
      className='mt-auto flex max-h-36 min-w-0 grow flex-col'
    >
      <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-base font-semibold'>本周活跃度</h2>
        <span className='flex gap-3 text-xs text-muted-foreground tabular-nums'>
          <span className='flex items-center gap-1.5'>
            <span
              aria-hidden
              className='h-1.5 w-2.5 rounded-[2px] bg-foreground'
            />
            {editsReady
              ? `编辑 ${totalEdits} 次`
              : edits.error
                ? '编辑数据不可用'
                : '编辑加载中'}
          </span>
          <span className='flex items-center gap-1.5'>
            <span
              aria-hidden
              className='h-1.5 w-2.5 rounded-[2px] bg-muted-foreground'
            />
            {jobsReady
              ? `投递 ${totalApplies} 次`
              : jobs.error
                ? '投递数据不可用'
                : '投递加载中'}
          </span>
        </span>
      </div>
      <AnimatedContent
        mode='popLayout'
        className='flex grow flex-col'
        animationKey={loaded ? 'chart' : loading ? 'loading' : 'failed'}
      >
        {loaded ? (
          <ActivityChart activity={activity} />
        ) : loading ? (
          <ActivitySkeleton />
        ) : null}
      </AnimatedContent>
    </section>
  )
}
