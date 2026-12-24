import type { CSSProperties } from 'react'
import { useLayoutEffect, useRef } from 'react'
import { Check, ChevronDown, Minus } from 'lucide-react'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { getApplicationStageProgress } from '@/modules/tracker/domain/process/workflow'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import {
  ACTIVE_APPLICATION_STAGES,
  APPLICATION_STATUS_CONFIG,
} from '../../../const'
import useTrackerStore from '../../../store'
import { selectTrackerDrawerJob } from '../../../store/selectors'
import { StageMenu } from '../stage-menu'
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from './stepper'

interface ProgressTimelineProps {
  viewingStage: ApplicationStatus | null
  onStageClick: (status: ApplicationStatus) => void
  onChange: (status: ApplicationStatus) => void
}

const shortLabels = ['已保存', '已投递', '测评', '筛选', '笔试', '面试']

const triggerClass =
  'w-[45px] justify-center gap-1.5 hover:text-indigo-600 @min-[43rem]/detail:w-auto @min-[43rem]/detail:flex-row @min-[43rem]/detail:gap-2'

const titleClass =
  'text-[13px] @min-[43rem]/detail:text-sm group-hover/step:text-indigo-600 dark:group-hover/step:text-indigo-400'

export default function ProgressTimeline({
  viewingStage,
  onStageClick,
  onChange,
}: ProgressTimelineProps) {
  const job = useTrackerStore(selectTrackerDrawerJob)
  const reduce = useReducedMotion()
  const viewportRef = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const panel = viewportRef.current

    if (!panel || panel.scrollWidth <= panel.clientWidth) return

    const current = panel.querySelector('[aria-current="step"]')

    if (!current) return

    const bounds = panel.getBoundingClientRect()
    const step = current.getBoundingClientRect()

    if (step.left < bounds.left || step.right > bounds.right)
      panel.scrollLeft +=
        step.left - bounds.left - (bounds.width - step.width) / 2
  }, [job?.id, job?.status])

  if (!job) return null

  const progress = getApplicationStageProgress(job)
  const ended = job.status === 'offer' || job.status === 'rejected'

  const resultLabel = ended
    ? APPLICATION_STATUS_CONFIG[job.status].label
    : '结果'

  return (
    <section
      ref={viewportRef}
      aria-label='求职流程'
      className='scrollbar-thin-subtle -mx-1 min-w-0 overflow-x-auto overscroll-x-contain px-1 py-3 @min-[26rem]/detail:mr-0 @min-[26rem]/detail:pr-3 @min-[43rem]/detail:py-4 @min-[43rem]/detail:pr-1'
      style={
        {
          '--stepper-duration': `${reduce ? 0 : DURATION.fast}s`,
          '--stepper-ease': `cubic-bezier(${EASE.out.join(',')})`,
        } as CSSProperties
      }
    >
      <Stepper
        aria-label='求职阶段'
        className='min-w-[337px] items-center py-1 pr-2 @min-[26rem]/detail:pr-0'
      >
        {ACTIVE_APPLICATION_STAGES.map((status, index) => {
          const current = job.status === status
          const state = progress[index]
          const completed = state === 'completed'
          const skipped = state === 'skipped'
          const label = APPLICATION_STATUS_CONFIG[status].label

          const stateLabel = current
            ? '当前阶段'
            : completed
              ? '已完成'
              : skipped
                ? '未进行'
                : '尚未开始'

          const connected =
            completed &&
            (index === progress.length - 1
              ? ended
              : ['active', 'completed'].includes(progress[index + 1]))

          return (
            <StepperItem
              key={status}
              state={state}
              className='items-center justify-start'
            >
              <StepperTrigger
                className={triggerClass}
                aria-label={`${label}，${stateLabel}`}
                aria-pressed={(viewingStage ?? job.status) === status}
                onClick={() => onStageClick(status)}
              >
                <StepperIndicator
                  className={cn(
                    'size-[15px] border-muted-foreground/40 @min-[43rem]/detail:size-[17px]',
                    'data-[state=completed]:border-indigo-500 data-[state=completed]:bg-indigo-500 data-[state=completed]:text-white',
                    'data-[state=active]:border-2 data-[state=active]:border-indigo-600 data-[state=active]:ring-indigo-500/15 dark:data-[state=active]:border-indigo-400',
                    viewingStage === status &&
                      !current &&
                      'ring-4 ring-indigo-500/15',
                  )}
                >
                  {completed ? (
                    <Check aria-hidden className='size-3' strokeWidth={3} />
                  ) : skipped ? (
                    <Minus aria-hidden className='size-3' />
                  ) : current ? (
                    <span className='size-[7px] rounded-full bg-indigo-600 dark:bg-indigo-400' />
                  ) : null}
                </StepperIndicator>
                <StepperTitle
                  className={cn(
                    titleClass,
                    'data-[state=active]:font-semibold data-[state=active]:text-indigo-600 dark:data-[state=active]:text-indigo-400',
                  )}
                >
                  {current ? label : shortLabels[index]}
                </StepperTitle>
              </StepperTrigger>
              <StepperSeparator
                className={cn(
                  'relative -mx-2.5 h-px flex-1 -translate-y-3.5 @min-[43rem]/detail:mx-2 @min-[43rem]/detail:h-0.5 @min-[43rem]/detail:translate-y-0',
                  connected && 'bg-indigo-300 dark:bg-indigo-500/75',
                )}
              />
            </StepperItem>
          )
        })}
        <StepperItem
          state={ended ? 'active' : 'inactive'}
          className='flex-none'
        >
          <StageMenu
            job={job}
            onChange={onChange}
            resultTrigger={
              <StepperTrigger
                aria-label={`${resultLabel}，选择结果`}
                className={cn(triggerClass, 'group/result')}
              >
                <StepperIndicator
                  className={cn(
                    'size-[15px] border-muted-foreground/40 @min-[43rem]/detail:size-[17px]',
                    job.status === 'offer' &&
                      'data-[state=active]:border-emerald-700 data-[state=active]:bg-emerald-700 data-[state=active]:text-white data-[state=active]:ring-emerald-500/15',
                    job.status === 'rejected' &&
                      'data-[state=active]:bg-foreground data-[state=active]:text-background',
                  )}
                >
                  {job.status === 'offer' ? (
                    <Check aria-hidden className='size-3' strokeWidth={3} />
                  ) : job.status === 'rejected' ? (
                    <span className='size-1.5 rounded-[1px] bg-current' />
                  ) : null}
                </StepperIndicator>
                <StepperTitle
                  className={cn(
                    titleClass,
                    ended && 'font-semibold',
                    job.status === 'offer' &&
                      'data-[state=active]:text-emerald-700 dark:data-[state=active]:text-emerald-400',
                  )}
                >
                  {resultLabel}
                </StepperTitle>
                <ChevronDown
                  aria-hidden
                  className='absolute top-[3px] -right-1.5 size-3.5 transition-transform duration-[var(--stepper-duration)] ease-[var(--stepper-ease)] group-aria-expanded/result:rotate-180 @min-[43rem]/detail:static'
                />
              </StepperTrigger>
            }
          />
        </StepperItem>
      </Stepper>
    </section>
  )
}
