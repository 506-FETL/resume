import type { DashboardInsights } from '../../insights'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AtsScoreDial } from '@/modules/optimization/ui/ats-score-dial'
import { StatSkeleton } from '@/modules/workspace/dashboard/skeleton'

export default function StatisticalCard({
  insights,
  jobsUnavailable,
  atsUnavailable,
}: {
  insights: DashboardInsights
  jobsUnavailable: boolean
  atsUnavailable: boolean
}) {
  const { funnel, jobsLoading, atsLoading } = insights
  const score = atsUnavailable ? null : funnel.avgAtsScore
  const check = !atsLoading && !atsUnavailable && !funnel.atsResumeCount

  return (
    <section aria-label='求职概况' className='border-y py-5'>
      <div className='mb-4 flex items-center justify-between'>
        <h2 className='text-lg font-semibold'>求职概况</h2>
        <Button
          variant='ghost'
          size='sm'
          asChild
          className='px-1 text-[13px] text-muted-foreground'
        >
          <Link to='/tracker'>
            求职看板
            <ArrowUpRight aria-hidden className='size-3.5' />
          </Link>
        </Button>
      </div>
      <div className='workspace-totals'>
        <div className='workspace-average flex min-w-0 items-center gap-3 sm:gap-4'>
          {atsLoading ? (
            <Skeleton className='size-14 shrink-0 rounded-full sm:size-20' />
          ) : (
            <AtsScoreDial score={score} label='平均 ATS 分' />
          )}
          <div className='text-xs font-medium sm:text-[15px]'>
            平均 ATS 分
            <div className='mt-1 text-xs font-normal text-muted-foreground tabular-nums sm:text-[13px]'>
              {atsLoading ? (
                <Skeleton className='h-4 w-14' />
              ) : atsUnavailable ? (
                '暂不可用'
              ) : check ? (
                <Button asChild variant='link' className='h-auto p-0 text-xs'>
                  <Link to='/optimize'>开始检测</Link>
                </Button>
              ) : score === null ? (
                '暂无有效分数'
              ) : (
                `${funnel.scoredResumeCount} 份简历`
              )}
            </div>
          </div>
        </div>
        {(
          [
            ['已投递', funnel.applied],
            ['面试中', funnel.interview],
            ['收到 Offer', funnel.offer],
          ] as const
        ).map(([name, count]) =>
          jobsLoading ? (
            <StatSkeleton key={name} title={name} />
          ) : (
            <div key={name} className='min-w-0'>
              <div className='text-2xl leading-tight font-semibold tracking-tight tabular-nums sm:text-3xl'>
                {jobsUnavailable ? '—' : count}
              </div>
              <div className='mt-1 text-xs text-muted-foreground sm:text-[13px]'>
                {name}
              </div>
            </div>
          ),
        )}
      </div>
    </section>
  )
}
