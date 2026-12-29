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
  'w-[clamp(38px,14cqi,40px)] min-w-0 shrink-0 justify-center gap-2 focus-visible:ring-inset focus-visible:ring-offset-0 @min-[43rem]/detail:w-auto @min-[43rem]/detail:flex-row @min-[43rem]/detail:gap-1.5 pointer-coarse:min-w-[min(44px,14cqi)]'

const titleClass =
  'text-xs leading-[17px] font-normal group-hover/step:text-foreground data-[state=active]:font-semibold @min-[43rem]/detail:text-[13px]'

const indicatorClass =
  'size-3.5 border-muted-foreground/40 data-[state=active]:size-[15px] data-[state=active]:border-foreground data-[state=active]:ring-0'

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
      className='scrollbar-thin-subtle min-w-0 overflow-x-auto overscroll-x-contain pt-[var(--tracker-section-gap,20px)] pb-3 @min-[43rem]/detail:pt-[18px] @min-[43rem]/detail:pb-[5px]'
      style={
        {
          '--stepper-duration': `${reduce ? 0 : DURATION.fast}s`,
          '--stepper-ease': `cubic-bezier(${EASE.out.join(',')})`,
        } as CSSProperties
      }
    >
      <Stepper aria-label='求职阶段' className='min-w-[266px] items-center'>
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
              className='items-center justify-start @min-[43rem]/detail:flex-auto'
            >
              <StepperTrigger
                className={triggerClass}
                aria-label={`${label}，${stateLabel}`}
                aria-pressed={(viewingStage ?? job.status) === status}
                onClick={() => onStageClick(status)}
              >
                <StepperIndicator
                  className={cn(
                    indicatorClass,
                    viewingStage === status &&
                      !current &&
                      'ring-4 ring-foreground/15',
                  )}
                >
                  {completed ? (
                    <Check aria-hidden className='size-2.5' strokeWidth={2.4} />
                  ) : skipped ? (
                    <Minus aria-hidden className='size-3' />
                  ) : current ? (
                    <span className='size-[7px] rounded-full bg-foreground' />
                  ) : null}
                </StepperIndicator>
                <StepperTitle className={titleClass}>
                  {current ? label : shortLabels[index]}
                </StepperTitle>
              </StepperTrigger>
              <StepperSeparator
                className={cn(
                  'relative -mx-[9px] h-px flex-1 -translate-y-[13px] @min-[43rem]/detail:mx-2 @min-[43rem]/detail:translate-y-0',
                  connected && 'bg-foreground/85',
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
                    indicatorClass,
                    ended &&
                      'data-[state=active]:bg-foreground data-[state=active]:text-background',
                  )}
                >
                  {job.status === 'offer' ? (
                    <Check aria-hidden className='size-2.5' strokeWidth={2.4} />
                  ) : job.status === 'rejected' ? (
                    <span className='size-1.5 rounded-[1px] bg-current' />
                  ) : null}
                </StepperIndicator>
                <StepperTitle className={titleClass}>
                  {resultLabel}
                </StepperTitle>
                <ChevronDown
                  aria-hidden
                  className='hidden size-3 transition-transform duration-[var(--stepper-duration)] ease-[var(--stepper-ease)] group-aria-expanded/result:rotate-180 @min-[43rem]/detail:block'
                />
              </StepperTrigger>
            }
          />
        </StepperItem>
      </Stepper>
    </section>
  )
}
