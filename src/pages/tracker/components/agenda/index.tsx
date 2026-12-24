import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import useMeasure from 'react-use-measure'
import { Button } from '@/components/ui/button'
import { AnimatedContent } from '@/components/motion/animated-content'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useTrackerRules } from '../../utils/current'
import { cn } from '@/lib/utils'
import { formatDate } from '@/utils/date'
import useTrackerStore from '../../store'

function calendarOrder(
  job: JobApplication,
  rules: NonNullable<ReturnType<typeof useTrackerRules>>,
) {
  const days = rules.getDaysUntil(job.next_action_date)

  if (days != null) return days

  if (rules.isJobPendingFollowUp(job)) return 0.5

  return Infinity
}

function DateLeaf({ compact, today }: { compact: boolean; today: string }) {
  const [, month, day] = today.split('-')

  const ring = cn(
    'absolute rounded-full border-[#292821] bg-white',
    compact
      ? '-top-1 h-[7px] w-[3px] border'
      : '-top-1.5 h-2.5 w-1 border-[1.5px]',
  )

  return (
    <time
      dateTime={today}
      className={cn(
        'relative flex shrink-0 -rotate-3 flex-col items-center border-[1.5px] border-[#292821] bg-[#fffefa] text-[#292821] shadow-[0_2px_0_#d3cfc1,0_3px_0_#292821]',
        compact ? 'h-8 w-[30px] rounded-[5px]' : 'h-12 w-11 rounded-[7px]',
      )}
    >
      <span className={cn(ring, compact ? 'left-1.5' : 'left-2')} />
      <span className={cn(ring, compact ? 'right-1.5' : 'right-2')} />
      <span
        className={cn(
          'w-full border-b-[1.5px] border-[#292821] bg-[#fac14c] pt-0.5 text-center font-semibold',
          compact
            ? 'rounded-t-[3px] text-[8px] leading-[10px]'
            : 'rounded-t-[5px] text-[10px] leading-4',
        )}
      >
        {Number(month)}月
      </span>
      <span
        className={cn(
          'font-bold tracking-tight',
          compact ? 'text-[15px] leading-4' : 'text-[21px] leading-6',
        )}
      >
        {Number(day)}
      </span>
    </time>
  )
}

export function Agenda({
  jobs,
  onPick,
  inlineWidth,
}: {
  jobs: JobApplication[]
  onPick?: () => void
  inlineWidth?: number
}) {
  const [measure, { width }] = useMeasure({ offsetSize: true })
  const [offset, setOffset] = useState(0)
  const reduce = useReducedMotion()
  const inline = inlineWidth !== undefined
  const tight = inline && inlineWidth < 220

  const count = inline
    ? inlineWidth >= 528
      ? 3
      : inlineWidth >= 354
        ? 2
        : 1
    : width >= 920
      ? 3
      : width >= 610
        ? 2
        : 1

  const open = useTrackerStore((state) => state.openJobDrawer)
  const rules = useTrackerRules()

  const items = useMemo(
    () =>
      !rules
        ? []
        : jobs
            .filter(rules.canFollowUp)
            .map((job) => ({ job, order: calendarOrder(job, rules) }))
            .filter((item) => Number.isFinite(item.order))
            .sort(
              (a, b) =>
                a.order - b.order ||
                Date.parse(a.job.updated_at) - Date.parse(b.job.updated_at),
            ),
    [jobs, rules],
  )

  const complete = useTrackerStore((state) => state.scopeComplete)

  const pending = useTrackerStore(
    (state) => state.boardTarget?.metric === 'pending',
  )

  const last = items.length ? Math.floor((items.length - 1) / count) * count : 0
  const start = Math.min(last, Math.floor(offset / count) * count)
  const page = items.slice(start, start + count)

  if (!rules) return null

  return (
    <section
      aria-label='跟进安排'
      ref={inline ? undefined : measure}
      className={cn(
        'flex min-w-0 items-center',
        inline
          ? 'h-11 gap-1 rounded-lg bg-muted/55 pr-1 pl-2'
          : 'mb-4 shrink-0 gap-3 rounded-xl border border-border/70 bg-[color-mix(in_oklab,var(--background),#e8b556_5%)] px-3 py-3 @min-[610px]/tracker:gap-5 @min-[610px]/tracker:px-5 dark:bg-muted/45 [@media(max-height:610px)]:hidden',
        tight && 'gap-0 pr-0 pl-1.5',
        !inline && pending && 'border-foreground/30',
        !inline &&
          onPick &&
          'mb-0 border-none bg-background [@media(max-height:610px)]:flex',
      )}
    >
      <DateLeaf compact={inline} today={rules.today} />
      <div
        className={cn(
          'order-2 shrink-0 @min-[750px]/tracker:order-none @min-[750px]/tracker:border-r @min-[750px]/tracker:pr-5',
          last === 0 && 'hidden @min-[750px]/tracker:block',
        )}
      >
        <h2 className='hidden text-sm font-semibold @min-[750px]/tracker:block'>
          跟进安排
        </h2>
        {last > 0 && (
          <div
            className={cn(
              'flex items-center @min-[750px]/tracker:-mx-2 @min-[750px]/tracker:mt-1',
              tight && '[&>button]:w-6',
            )}
          >
            <Button
              variant='ghost'
              size='icon-sm'
              className='h-10 w-7 @min-[750px]/tracker:h-6 @min-[750px]/tracker:w-6'
              aria-label='上一组跟进安排'
              disabled={start === 0}
              onClick={() => setOffset(start - count)}
            >
              <ChevronLeft />
            </Button>
            <span
              className='hidden text-xs text-muted-foreground tabular-nums @min-[750px]/tracker:block'
              aria-live='polite'
            >
              {start / count + 1} / {last / count + 1}
            </span>
            <Button
              variant='ghost'
              size='icon-sm'
              className='h-10 w-7 @min-[750px]/tracker:h-6 @min-[750px]/tracker:w-6'
              aria-label='下一组跟进安排'
              disabled={start === last}
              onClick={() => setOffset(start + count)}
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </div>
      <div className='relative order-1 min-w-0 flex-1'>
        {!items.length ? (
          <p
            role='status'
            className={cn(
              'text-sm text-muted-foreground @min-[610px]/tracker:px-2',
              inline && 'truncate px-2 text-xs',
            )}
          >
            {!complete
              ? '已加载的职位暂无跟进安排'
              : pending
                ? '暂无待跟进的职位'
                : '暂无跟进安排'}
          </p>
        ) : (
          <AnimatedContent animationKey={start}>
            <div
              className='grid min-w-0 divide-x divide-border/80'
              style={{
                gridTemplateColumns:
                  'repeat(' + Math.min(count, items.length) + ',minmax(0,1fr))',
              }}
            >
              {page.map(({ job, order }) => {
                const badge = rules.getNextActionBadge(job)

                const label =
                  order > 1
                    ? formatDate(job.next_action_date, 'M月D日')
                    : (badge?.label ?? rules.getDaysInStage(job) + ' 天未更新')

                return (
                  <div
                    key={job.id}
                    className='min-w-0 @min-[610px]/tracker:px-3 first:pl-0 last:pr-0'
                  >
                    <Button
                      variant='ghost'
                      title={
                        inline
                          ? [
                              label,
                              job.company,
                              job.next_action || job.position,
                            ].join(' · ')
                          : undefined
                      }
                      className={cn(
                        'group/item h-auto w-full min-w-0 justify-start gap-1 rounded-md px-1 py-1 text-left hover:bg-foreground/5 @min-[610px]/tracker:px-2',
                        inline && 'h-10 px-2 py-0',
                        tight && 'px-1',
                      )}
                      onClick={(event) => {
                        const trigger = onPick
                          ? document.getElementById('tracker-agenda')
                          : event.currentTarget

                        trigger?.focus({ preventScroll: true })
                        open(job)
                        onPick?.()
                      }}
                    >
                      <span
                        className={cn('min-w-0 flex-1', !inline && 'space-y-1')}
                      >
                        <span
                          className={cn(
                            'flex items-center gap-2 text-xs font-normal text-muted-foreground',
                            tight && 'gap-1',
                          )}
                        >
                          <span
                            className={cn(
                              'shrink-0 font-medium tabular-nums',
                              inline && 'max-w-full truncate',
                              order < 0 && 'text-destructive',
                              order === 0 &&
                                'text-amber-800 dark:text-amber-400',
                            )}
                          >
                            {label}
                          </span>
                          <span className='truncate'>{job.company}</span>
                        </span>
                        <span
                          className={cn(
                            'block truncate text-sm font-semibold',
                            inline && 'text-[13px] leading-[18px]',
                          )}
                        >
                          {job.next_action || job.position}
                        </span>
                      </span>
                      {!inline && (
                        <ArrowUpRight
                          style={reduce ? { transition: 'none' } : undefined}
                          className='size-3.5 text-muted-foreground transition-[opacity,transform] duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease) [@media(hover:hover)]:opacity-0 group-hover/item:opacity-100 group-focus-visible/item:opacity-100 motion-safe:group-hover/item:translate-x-0.5 motion-safe:group-hover/item:-translate-y-0.5'
                        />
                      )}
                    </Button>
                  </div>
                )
              })}
            </div>
          </AnimatedContent>
        )}
      </div>
    </section>
  )
}
