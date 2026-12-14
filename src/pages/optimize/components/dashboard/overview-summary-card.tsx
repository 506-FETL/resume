import type { Scores, ScoreKey } from '../../types'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Progress } from '@/components/ui/progress'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { isAtsFindingPending } from '@/lib/ats/status'
import { cn } from '@/lib/utils'
import { SCORE_LABELS } from '../../const'
import useAtsStore from '../../store'
import { calculateRating } from '../../utils/values'
import RepairChecklist from '../repair-checklist'
import AssessmentBasisCard from './assessment-basis-card'

function ScoreRing({ score }: { score: number }) {
  const reduced = useReducedMotion()
  const ratio = Math.max(0, Math.min(100, score))

  return (
    <div className='relative grid size-[4.5rem] shrink-0 place-items-center sm:size-24'>
      <svg
        aria-hidden
        viewBox='0 0 100 100'
        fill='none'
        strokeWidth={6}
        className='absolute inset-0 -rotate-90'
      >
        <circle
          cx='50'
          cy='50'
          r='46'
          stroke='currentColor'
          className='text-muted'
        />
        <circle
          cx='50'
          cy='50'
          r='46'
          pathLength={100}
          stroke='currentColor'
          strokeLinecap={ratio ? 'round' : 'butt'}
          strokeDasharray='100'
          strokeDashoffset={100 - ratio}
          className={cn(
            calculateRating(score),
            !reduced &&
              'transition-[stroke-dashoffset] duration-(--ui-motion-base) ease-(--ui-motion-enter-ease)',
          )}
        />
      </svg>
      <span className='text-[1.65rem] font-semibold tracking-tighter tabular-nums sm:text-4xl'>
        {score}
        <span className='sr-only'> / 100 分</span>
      </span>
    </div>
  )
}

function Dimensions({ scores }: { scores: Scores }) {
  const reduced = useReducedMotion()

  return (
    <dl
      aria-label='各项得分'
      className='hidden min-w-0 grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1.5 text-xs @min-[52rem]:grid'
    >
      {(Object.keys(SCORE_LABELS) as ScoreKey[]).map((key) => {
        const item = scores[key]

        if (!item || item.max <= 0) return null

        return (
          <div key={key} className='contents'>
            <dt className='text-muted-foreground'>{SCORE_LABELS[key]}</dt>
            <dd className='col-span-2 grid grid-cols-subgrid items-center'>
              <Progress
                aria-hidden
                value={(100 * item.score) / item.max}
                className={cn(
                  'h-1.5 bg-muted [&>div]:rounded-full [&>div]:bg-foreground/70',
                  reduced && '[&>div]:transition-none',
                )}
              />
              <span className='text-right font-medium tabular-nums'>
                {item.score}
                <span className='font-normal text-muted-foreground'>
                  {' '}
                  / {item.max}
                </span>
              </span>
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

export default function OverviewSummaryCard() {
  const report = useAtsStore((s) => s.currentAtsConfig)
  const reduced = useReducedMotion()
  const [open, setOpen] = useState(false)

  if (!report) return null

  const { summary, readabilityIndex, findings, meta, scores } = report
  const all = Object.values(findings).flat()
  const pending = all.filter(isAtsFindingPending).length
  const done = all.length - pending
  const conclusion = meta?.assessment?.basisSummary || readabilityIndex?.summary
  const hasDetails = Boolean(scores)

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className='@container min-w-0 rounded-xl border bg-card'
    >
      <section
        aria-label='诊断概览'
        className='grid min-w-0 items-center gap-4 p-4 @min-[38rem]:grid-cols-[minmax(0,1fr)_11rem] @min-[38rem]:gap-6 @min-[38rem]:px-6 @min-[38rem]:py-5 @min-[52rem]:grid-cols-[minmax(0,1.5fr)_minmax(15rem,1fr)_11rem] @min-[64rem]:gap-9 @min-[64rem]:grid-cols-[minmax(0,1.45fr)_minmax(17rem,1fr)_13rem]'
      >
        <div className='flex min-w-0 items-center gap-4 sm:gap-6'>
          <ScoreRing score={summary.overall_score} />
          <div className='min-w-0 space-y-1.5'>
            <div className='flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground'>
              <h2>{done ? '上次检测评分' : '简历评分'}</h2>
              {summary.grade && (
                <span
                  className={cn(
                    'font-medium',
                    calculateRating(summary.overall_score),
                  )}
                >
                  {summary.grade}
                </span>
              )}
            </div>
            {conclusion && (
              <p
                className={cn(
                  'font-semibold leading-6 text-pretty wrap-anywhere sm:text-[17px] sm:leading-[1.55]',
                  !open && hasDetails && 'line-clamp-2',
                )}
              >
                {conclusion}
              </p>
            )}
            <div className='flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground'>
              {readabilityIndex?.score != null && (
                <span>可读性 {readabilityIndex.score} / 10</span>
              )}
              {hasDetails && (
                <CollapsibleTrigger asChild>
                  <Button
                    size='sm'
                    variant='link'
                    className='group h-6 gap-1 px-0 text-xs'
                  >
                    {open ? '收起详情' : '评分详情'}
                    <ChevronDown
                      className={cn(
                        'size-3.5 group-data-[state=open]:rotate-180',
                        !reduced &&
                          'transition-transform duration-(--ui-motion-fast)',
                      )}
                    />
                  </Button>
                </CollapsibleTrigger>
              )}
            </div>
          </div>
        </div>
        {scores ? (
          <Dimensions scores={scores} />
        ) : (
          <div className='hidden @min-[52rem]:block' />
        )}
        <div className='flex items-center justify-between gap-4 border-t pt-3 @min-[38rem]:flex-col @min-[38rem]:items-stretch @min-[38rem]:gap-4 @min-[38rem]:border-t-0 @min-[38rem]:border-l @min-[38rem]:pt-0 @min-[38rem]:pl-6 @min-[64rem]:pl-9'>
          <div className='min-w-0 flex-1 space-y-2.5'>
            {all.length ? (
              <>
                <div className='flex items-center justify-between gap-1 text-[13px]'>
                  <span>已处理</span>
                  <span
                    role='status'
                    className='font-medium whitespace-nowrap tabular-nums'
                  >
                    {done} / {all.length}
                    <span className='sr-only'> 个问题</span>
                  </span>
                </div>
                <Progress
                  aria-label='问题处理进度'
                  value={(100 * done) / all.length}
                  className={cn(
                    '[&>div]:bg-emerald-600',
                    reduced && '[&>div]:transition-none',
                  )}
                />
              </>
            ) : (
              <span className='text-sm font-medium'>未发现问题</span>
            )}
          </div>
          <RepairChecklist />
        </div>
      </section>
      <CollapsibleContent
        inert={!open}
        className='overflow-hidden px-4 sm:px-6'
        style={reduced ? { animationDuration: '0s' } : undefined}
      >
        <div className='pb-5'>
          <AssessmentBasisCard />
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
