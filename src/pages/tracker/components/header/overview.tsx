import { ChartNoAxesCombined } from 'lucide-react'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { useTrackerOverview } from '../../hooks/use-tracker-overview'
import { AgendaToggle } from './agenda-toggle'
import ResponseRate from '../response-rate'
import useTrackerStore from '../../store'

export function OverviewActions({ jobs }: { jobs: JobApplication[] }) {
  const { stats, historyBusy, historyError } = useTrackerOverview()
  const retry = useTrackerStore((state) => state.refreshJobCounts)

  return (
    <>
      <AgendaToggle jobs={jobs} />
      <Popover>
        <PopoverTrigger asChild>
          <Button variant='ghost' aria-label='投递统计' className='px-2'>
            <ChartNoAxesCombined className='text-muted-foreground' />
            <span className='hidden @min-[47rem]/actions:inline'>投递统计</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align='end' className='w-72 gap-3 rounded-xl'>
          <div className='flex items-center justify-between'>
            <h2 className='font-semibold'>投递统计</h2>
            <ResponseRate />
          </div>
          {historyBusy ? (
            <Skeleton className='h-14' />
          ) : historyError ? (
            <Button variant='outline' onClick={() => retry()}>
              重新加载统计
            </Button>
          ) : (
            <dl className='grid grid-cols-2 gap-3 border-t pt-3 text-sm'>
              <div>
                <dt className='text-muted-foreground'>确认投递</dt>
                <dd className='text-2xl font-semibold tabular-nums'>
                  {stats.historicalApplied}
                </dd>
              </div>
              <div>
                <dt className='text-muted-foreground'>进入测评及后续</dt>
                <dd className='text-2xl font-semibold tabular-nums'>
                  {stats.responded}
                </dd>
              </div>
            </dl>
          )}
          {stats.unresolvedSubmissions > 0 && (
            <p className='text-xs text-muted-foreground'>
              {stats.unresolvedSubmissions} 个职位的投递记录待确认
            </p>
          )}
        </PopoverContent>
      </Popover>
    </>
  )
}
