import type { RefObject } from 'react'
import type { ResumeCheckIssue } from '@/modules/optimization/domain/checks/types'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { AccordionContent } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import { useResumeCheckStore } from '../../store/checks'
import {
  applyCheckSuggestion,
  editCheckIssue,
  keepCheckIssue,
} from '../../utils/check-actions'

export function IssueDetails({
  issue,
  targetIndex,
  targetCount,
  message,
  disabled,
  focusRef,
}: {
  issue: ResumeCheckIssue
  targetIndex: number
  targetCount: number
  message: string | null
  disabled: boolean
  focusRef: RefObject<HTMLHeadingElement | null>
}) {
  const reduced = useReducedMotion()
  const target = issue.targets[targetIndex]

  return (
    <AccordionContent
      className='flex flex-col gap-3 px-1 @min-[420px]/panel:pl-11 [&_p:not(:last-child)]:mb-0'
      style={{
        animationDuration: `${reduced ? 0 : DURATION.fast}s`,
      }}
    >
      <p className='text-sm leading-relaxed text-foreground/85'>
        {issue.kind === 'example'
          ? '请核对以下内容，确认与实际情况一致后可保留。'
          : issue.detail}
      </p>
      {message && (
        <p className='text-xs text-muted-foreground' role='status'>
          {message}
        </p>
      )}
      {!!target?.quote && (
        <div className='max-h-36 overflow-auto wrap-anywhere rounded-lg border bg-background px-3 py-2.5 text-sm leading-relaxed'>
          <span
            className={
              issue.replacement ? 'text-muted-foreground line-through' : ''
            }
          >
            {target.quote}
          </span>
          {issue.replacement && (
            <>
              <ArrowRight
                className='inline size-4 mx-2 text-muted-foreground'
                aria-hidden
              />
              <span className='bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-medium'>
                {issue.replacement}
              </span>
            </>
          )}
        </div>
      )}
      {targetCount > 1 && (
        <div className='flex items-center justify-between gap-2 text-xs tabular-nums text-muted-foreground'>
          <span>
            第 {targetIndex + 1} / {targetCount} 处
          </span>
          <Button
            size='sm'
            variant='ghost'
            onClick={() =>
              useResumeCheckStore
                .getState()
                .locate(issue.id, (targetIndex + 1) % targetCount)
            }
          >
            下一处
            <ChevronRight />
          </Button>
        </div>
      )}
      <div className='flex flex-wrap gap-1.5 max-md:[&_button]:h-9'>
        {!issue.resolved && issue.source === 'layout' && (
          <Button
            size='sm'
            disabled={disabled}
            onClick={() => useResumeCheckStore.getState().setTab('layout')}
          >
            调整排版
          </Button>
        )}
        {issue.resolved ? (
          <Button
            size='sm'
            variant='outline'
            disabled={disabled}
            onClick={() => {
              focusRef.current?.focus({ preventScroll: true })

              keepCheckIssue(issue, false)
            }}
          >
            恢复提醒
          </Button>
        ) : (
          <>
            {issue.replacement && (
              <Button
                size='sm'
                variant='default'
                disabled={disabled}
                onClick={() => {
                  focusRef.current?.focus({ preventScroll: true })

                  applyCheckSuggestion(issue)
                }}
              >
                采用建议
              </Button>
            )}
            {issue.source !== 'layout' && targetCount > 0 && (
              <Button
                size='sm'
                variant={issue.replacement ? 'ghost' : 'default'}
                disabled={disabled}
                onClick={() => editCheckIssue(issue, targetIndex)}
              >
                前往修改
              </Button>
            )}
            <Button
              size='sm'
              variant='ghost'
              disabled={disabled}
              onClick={() => {
                focusRef.current?.focus({ preventScroll: true })

                keepCheckIssue(issue, true)
              }}
            >
              {issue.source === 'layout'
                ? '暂不调整'
                : issue.severity === 'warning'
                  ? '确认无误'
                  : !target?.quote
                    ? '暂不填写'
                    : '保留原文'}
            </Button>
          </>
        )}
      </div>
    </AccordionContent>
  )
}
