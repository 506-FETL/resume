import type { AtsEvaluationResult, AtsProgress } from '../../../types'
import { Check, X } from 'lucide-react'
import { AtsScoreDial } from '@/modules/optimization/ui/ats-score-dial'
import { Spinner } from '@/components/ui/spinner'
import { isAtsFindingPending } from '@/modules/optimization/domain/ats/status'
import { cn } from '@/lib/utils'
import { analysisSteps } from '../../../utils/analysis'

const labels = {
  active: '进行中',
  pending: '等待中',
  complete: '已完成',
  failed: '未完成',
}

function ReportSummary({ report }: { report: AtsEvaluationResult }) {
  const pending = Object.values(report.findings)
    .flat()
    .filter(isAtsFindingPending)

  const high = report.findings.high.filter(isAtsFindingPending).length

  return (
    <div className='flex items-center gap-4 rounded-xl bg-muted/60 p-4 sm:gap-5'>
      <AtsScoreDial
        score={report.summary.overall_score}
        label='本次检测评分'
        className='size-16 text-2xl sm:size-[4.5rem] sm:text-[1.625rem]'
      />
      <div className='min-w-0 space-y-1'>
        <p className='text-base font-semibold'>检测报告已保存</p>
        <p className='text-sm leading-6 text-muted-foreground'>
          {pending.length ? `${pending.length} 项待处理` : '暂无待处理的问题'}
          {high > 0 && (
            <span className='text-rose-700 dark:text-rose-300'>
              ，其中 {high} 项严重问题
            </span>
          )}
        </p>
      </div>
    </div>
  )
}

interface Props {
  progress: AtsProgress
  report: AtsEvaluationResult | null
  error: string | null
}

export default function AnalysisProgress({ progress, report, error }: Props) {
  const steps = analysisSteps(progress)
  const current = steps.find((step) => step.state === 'active')

  return (
    <div className='min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 md:px-6 md:pb-5'>
      <div role='status' aria-atomic='true'>
        {report ? (
          <ReportSummary report={report} />
        ) : (
          current && <span className='sr-only'>正在{current.label}</span>
        )}
      </div>
      {error && (
        <p
          role='alert'
          className='rounded-xl bg-destructive/5 px-4 py-3 text-sm leading-6 wrap-anywhere text-destructive'
        >
          {error}
        </p>
      )}
      <ol
        aria-label='检测步骤'
        className={cn('text-sm', (error || report) && 'mt-3')}
      >
        {steps.map(({ label, state }, index) => (
          <li
            key={label}
            aria-current={state === 'active' ? 'step' : undefined}
            className={cn(
              'relative flex items-center gap-3 rounded-lg px-3 py-3 after:absolute after:top-[calc(50%+0.875rem)] after:left-[21.5px] after:h-5 after:w-px after:bg-border last:after:hidden',
              state === 'complete' && 'after:bg-emerald-600/35',
              state === 'pending' && 'text-muted-foreground',
              state === 'active' && 'bg-muted/70 font-semibold',
              state === 'failed' && 'font-medium text-destructive',
            )}
          >
            <span
              aria-hidden='true'
              className={cn(
                'grid size-5 shrink-0 place-items-center rounded-full text-xs tabular-nums',
                state === 'pending' && 'border',
                state === 'failed' && 'bg-destructive text-white',
                state === 'complete' &&
                  'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950',
              )}
            >
              {state === 'complete' ? (
                <Check className='size-3.5' strokeWidth={3} />
              ) : state === 'failed' ? (
                <X className='size-3.5' strokeWidth={3} />
              ) : state === 'active' ? (
                <Spinner className='size-5' />
              ) : (
                index + 1
              )}
            </span>
            {label}
            <span
              className={cn(
                'ml-auto text-xs font-medium',
                state === 'complete' &&
                  'text-emerald-700 dark:text-emerald-400',
              )}
            >
              {labels[state]}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
