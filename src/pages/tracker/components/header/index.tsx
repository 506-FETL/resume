import type { MouseEvent } from 'react'
import { TRACKER_HEADER, TRACKER_ADD_BUTTON } from '@/flows/tracker/layout'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { OverviewActions } from './overview'
import { PageTitle } from '@/components/layout/page-layout'
import { Minimize2, Plus, SquarePen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { TRACKER_PRIMARY_ACTION_TEXT } from '../../const'
import { useTrackerOverview } from '../../hooks/use-tracker-overview'
import useTrackerStore from '../../store'
import { ViewToggle } from '@/flows/tracker/components/view-toggle'
import ResponseRate from '../response-rate'

export default function TrackerHeader({
  jobs,
  firstJob = false,
}: {
  jobs: JobApplication[]
  firstJob?: boolean
}) {
  const adding = useTrackerStore(
    (state) => state.addDrawerOpen && !state.quickAdd,
  )

  const draft = useTrackerStore(
    (state) => state.quickAdd || Boolean(state.addDraft),
  )

  const isMobile = useIsMobile()
  const viewMode = useTrackerStore((state) => state.viewMode)
  const setViewMode = useTrackerStore((state) => state.setViewMode)

  const { stats, busy, error } = useTrackerOverview()
  const openAddDrawer = useTrackerStore((state) => state.openAddDrawer)

  const countsError = useTrackerStore((state) => state.countsError)
  const retryCounts = useTrackerStore((state) => state.refreshJobCounts)

  function addJob(event: MouseEvent<HTMLButtonElement>) {
    // WebKit 点击按钮时不会自动聚焦，先让弹层记住真正的触发元素。
    event.currentTarget.focus({ preventScroll: true })

    if (adding) useTrackerStore.getState().closeAddDrawer()
    else openAddDrawer()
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

  const Icon = adding ? Minimize2 : draft ? SquarePen : Plus

  const label = adding
    ? '收起草稿'
    : draft
      ? '继续填写'
      : TRACKER_PRIMARY_ACTION_TEXT

  return (
    <header className='@container/actions shrink-0'>
      <div className={TRACKER_HEADER}>
        <PageTitle className='shrink-0'>求职跟进</PageTitle>
        {!firstJob && (
          <>
            <ViewToggle viewMode={viewMode} onChange={setViewMode} />
            <div className='flex min-w-0 flex-1 items-center gap-1 @min-[43rem]/actions:gap-3'>
              {retry}
              <OverviewActions jobs={jobs} />
              <Button
                id='tracker-add-job'
                aria-label={label}
                className={TRACKER_ADD_BUTTON}
                variant={adding ? 'secondary' : 'default'}
                onClick={addJob}
              >
                <Icon />
                <span className='hidden @min-[38rem]/actions:inline'>
                  {label}
                </span>
              </Button>
            </div>
          </>
        )}
      </div>
    </header>
  )
}
