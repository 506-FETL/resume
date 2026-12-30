import dayjs from 'dayjs'
import { Button } from '@/components/ui/button'
import type {
  JobApplication,
  ApplicationStatus,
} from '@/modules/tracker/contracts/jobs'
import { getApplicationStageProgress } from '@/modules/tracker/domain/process/workflow'
import { cn } from '@/lib/utils'
import {
  ACTIVE_APPLICATION_STAGES,
  TERMINAL_APPLICATION_STATUSES,
} from '../../../const'
import { STAGE_ICON, STAGE_TITLE } from '../stage-menu/const'

export function StageHistory({
  job,
  displayStage,
  onView,
}: {
  job: JobApplication
  displayStage: ApplicationStatus
  onView: (status: ApplicationStatus) => void
}) {
  const progress = getApplicationStageProgress(job)

  const rows = [...ACTIVE_APPLICATION_STAGES, ...TERMINAL_APPLICATION_STATUSES]
    .filter(
      (stage, index) => stage === job.status || progress[index] === 'completed',
    )
    .map((stage) => ({
      stage,
      date: job.stage_details.find((detail) => detail.stage === stage)
        ?.start_date,
    }))
    .reverse()

  const terminal = job.status === 'rejected' || job.status === 'offer'
  const today = dayjs().startOf('day')
  const end = terminal ? rows[0]?.date : today
  const first = rows.at(-1)?.date
  const duration = end && first ? dayjs(end).diff(first, 'day') : null

  return (
    <section className='space-y-3' aria-label='阶段记录'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='text-[15px] leading-6 font-semibold'>阶段记录</h3>
        {duration !== null && duration >= 0 && (
          <span className='text-xs text-muted-foreground'>
            共 {duration} 天
          </span>
        )}
      </div>
      <div className='divide-y'>
        {rows.map(({ stage, date }, index) => {
          const Icon = STAGE_ICON[stage]
          const current = stage === job.status
          const next = index === 0 ? end : rows[index - 1].date
          const days = date && next ? dayjs(next).diff(date, 'day') : null

          return (
            <div key={stage} className='py-1'>
              <Button
                variant='ghost'
                onClick={() => onView(stage)}
                aria-pressed={displayStage === stage}
                className={cn(
                  'h-auto w-full justify-start gap-2 rounded-lg px-2 py-2 text-left text-[13px] whitespace-normal wrap-anywhere',
                  displayStage === stage && 'bg-muted text-foreground',
                )}
              >
                <Icon aria-hidden className='size-4 shrink-0' />
                <span className='min-w-0 flex-1 space-y-1'>
                  <span className='flex flex-wrap items-center gap-x-1 font-medium'>
                    {STAGE_TITLE[stage]}
                    {current && (
                      <span className='text-xs font-normal text-muted-foreground'>
                        · 当前
                      </span>
                    )}
                  </span>
                  <span className='block text-xs font-normal text-muted-foreground'>
                    {date
                      ? dayjs(date).format(
                          dayjs(date).year() === today.year()
                            ? 'M 月 D 日'
                            : 'YYYY 年 M 月 D 日',
                        )
                      : stage === 'applied' && job.has_submission === false
                        ? '未留存投递记录'
                        : '日期未知'}
                  </span>
                </span>
                {days !== null && days >= 0 && !(current && terminal) && (
                  <span className='shrink-0 text-xs font-normal text-muted-foreground'>
                    {days === 0 ? '当天' : `${days} 天`}
                  </span>
                )}
              </Button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
