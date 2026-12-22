import type { MouseEvent } from 'react'
import { PageTitle } from '@/components/layout/page-layout'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { TRACKER_PRIMARY_ACTION_TEXT } from '../../const'
import { useTrackerOverview } from '../../hooks/use-tracker-overview'
import useTrackerStore from '../../store'
import { ViewToggle } from './view-toggle'
import ResponseRate from '../response-rate'

export default function TrackerHeader() {
  const isMobile = useIsMobile()
  const { stats, busy, error } = useTrackerOverview()
  const openAddDrawer = useTrackerStore((state) => state.openAddDrawer)

  const countsError = useTrackerStore((state) => state.countsError)
  const retryCounts = useTrackerStore((state) => state.refreshJobCounts)

  function addJob(event: MouseEvent<HTMLButtonElement>) {
    // WebKit 点击按钮时不会自动聚焦，先让弹层记住真正的触发元素。
    event.currentTarget.focus({ preventScroll: true })
    openAddDrawer()
  }

  const retry = countsError && (
    <Button variant='ghost' size='sm' onClick={() => retryCounts()}>
      重试统计
    </Button>
  )

  if (isMobile) {
    return (
      <header className='flex shrink-0 items-start justify-between gap-2'>
        <div className='min-w-0'>
          <PageTitle>求职跟进</PageTitle>
          <div className='flex items-center gap-1 text-xs text-muted-foreground'>
            <span className='tabular-nums'>
              {busy || error ? '—' : stats.total} 个职位
            </span>
            <span aria-hidden>·</span>
            <ResponseRate />
            {retry}
          </div>
        </div>
        <Button className='h-10 shrink-0 rounded-xl px-3' onClick={addJob}>
          <Plus data-icon='inline-start' />
          新增
        </Button>
      </header>
    )
  }

  return (
    <header className='flex shrink-0 items-center justify-between gap-2'>
      <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-4'>
        <PageTitle>求职跟进</PageTitle>
        <ResponseRate />
        {retry}
      </div>
      <div className='ml-auto flex items-center gap-2 @min-[640px]/workspace:gap-4'>
        <ViewToggle />
        <Button
          className='h-9 shrink-0 rounded-lg px-2.5 sm:px-3'
          onClick={addJob}
        >
          <Plus data-icon='inline-start' />
          <span className='hidden sm:inline'>
            {TRACKER_PRIMARY_ACTION_TEXT}
          </span>
          <span className='sm:hidden'>新增</span>
        </Button>
      </div>
    </header>
  )
}
