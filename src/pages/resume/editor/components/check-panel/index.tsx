import { OptionRowsSkeleton } from '@/components/loading-skeleton'
import { CheckPanelFooter } from './footer'
import { memo, useRef } from 'react'
import { AnimatePresence } from 'motion/react'
import { useShallow } from 'zustand/react/shallow'
import type { CheckSeverity } from '@/modules/optimization/domain/checks/types'
import { CircleAlert, RotateCw } from 'lucide-react'
import { EmptyResult } from './empty-result'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { AnimatedContent } from '@/components/motion/animated-content'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Accordion, AccordionItem } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { DURATION, EASE } from '@/lib/motion'
import { IssueHeading } from './issue-heading'
import { cn } from '@/lib/utils'
import { useResumeReviewStore } from '../../review-store'
import { useResumeCheckStore } from '../../store/checks'
import { IssueDetails } from './issue-details'
import { CHECK_LEVELS } from '../../utils/check-presentation'

function CheckPanel() {
  const state = useResumeCheckStore(
    useShallow((state) => ({
      busy: state.busy,
      filter: state.filter,
      issues: state.issues,
      locate: state.locate,
      locationMessage: state.locationMessage,
      proofreadStatus: state.proofreadStatus,
      ruleError: state.ruleError,
      ruleStatus: state.ruleStatus,
      selectedIssueId: state.selectedIssueId,
      selectedTargetIndex: state.selectedTargetIndex,
      setFilter: state.setFilter,
      sourceError: state.sourceError,
    })),
  )

  const review = useResumeReviewStore((value) => value.active)
  const reduced = useReducedMotion()
  const focusRef = useRef<HTMLHeadingElement>(null)
  const active = state.issues.filter((issue) => !issue.resolved)
  const resolved = state.issues.filter((issue) => issue.resolved)
  const counts = { error: 0, warning: 0, suggestion: 0 }

  active.forEach((issue) => {
    counts[issue.severity] += 1
  })

  const visible =
    state.filter === 'resolved'
      ? resolved
      : active.filter(
          (issue) => state.filter === 'all' || issue.severity === state.filter,
        )

  const disabled = review || state.busy || state.ruleStatus !== 'ready'

  const ready = state.ruleStatus === 'ready'
  const error = state.ruleStatus === 'error'
  const empty = ready && !active.length && state.filter !== 'resolved'

  const filters = [
    { value: 'all' as const, label: '全部', count: active.length },
    ...(Object.keys(CHECK_LEVELS) as CheckSeverity[]).map((value) => ({
      value,
      label: CHECK_LEVELS[value].label,
      count: counts[value],
    })),
    { value: 'resolved' as const, label: '已处理', count: resolved.length },
  ].filter(
    ({ value, count }) => value === 'all' || count || value === state.filter,
  )

  const hasFilters =
    !!state.issues.length &&
    (filters.length > 2 || resolved.length > 0 || state.filter !== 'all')

  const severity = (Object.keys(CHECK_LEVELS) as CheckSeverity[]).find(
    (level) => counts[level] === active.length,
  )

  const counter = {
    warning: ' 项待核对',
    error: ' 项错误',
    suggestion: ' 条建议',
  }

  const summary = error
    ? '本地检查未完成'
    : !ready
      ? '正在检查…'
      : active.length
        ? active.length + (severity ? counter[severity] : ' 项待处理')
        : state.filter === 'resolved'
          ? '已处理的提醒'
          : '简历检查'

  return (
    <div
      className='h-full min-h-0 overflow-y-auto overscroll-contain px-4 @min-[420px]/panel:px-6 scroll-pb-24'
      data-resume-check-panel
    >
      <div className='pt-4'>
        <div className='flex items-center justify-between gap-2'>
          <h3
            ref={focusRef}
            tabIndex={-1}
            className='text-base font-semibold tabular-nums outline-none'
            role='status'
          >
            {summary}
          </h3>
          <Button
            size='sm'
            variant='ghost'
            className='-mr-2 text-muted-foreground max-md:h-9'
            disabled={state.busy || state.ruleStatus === 'checking'}
            onClick={() =>
              useResumeCheckStore.setState((value) => ({
                revision: value.revision + 1,
              }))
            }
          >
            <RotateCw className='size-3.5' />
            重新检查
          </Button>
        </div>
        {hasFilters && (
          <div
            role='group'
            className='mt-2 flex flex-wrap gap-x-3 @min-[420px]/panel:gap-x-5 border-b'
            aria-label='按严重程度筛选'
          >
            {filters.map(({ value, label, count }) => (
              <Button
                key={value}
                variant='ghost'
                size='sm'
                aria-pressed={state.filter === value}
                className={cn(
                  'rounded-none px-0.5 h-10 -mb-px border-0 border-b-2 hover:bg-transparent',
                  state.filter === value
                    ? 'border-foreground font-semibold'
                    : 'text-muted-foreground border-transparent',
                )}
                onClick={() => state.setFilter(value)}
              >
                {label} <span className='text-xs tabular-nums'>{count}</span>
              </Button>
            ))}
          </div>
        )}
        {state.sourceError && (
          <p
            className='mt-3 text-sm text-amber-700 dark:text-amber-300'
            role='alert'
          >
            来源记录未能读取，可重新检查。正文检查与导出仍可使用。
          </p>
        )}
      </div>
      <div
        className={cn(
          empty &&
            'pt-[min(9dvh,5rem)] [@container_editor-drawer_(max-height:500px)]:pt-0',
        )}
      >
        <AnimatedContent
          animationKey={
            visible.length
              ? 'issues'
              : 'empty-' + state.filter + '-' + state.ruleStatus
          }
        >
          {!visible.length && !ready && !error ? (
            <OptionRowsSkeleton label='正在准备检查结果' />
          ) : error ? (
            <div
              className='my-4 flex gap-2 rounded-lg bg-destructive/5 p-4 text-sm text-destructive'
              role='alert'
            >
              <CircleAlert className='size-5 shrink-0' />
              {state.ruleError || '暂时无法完成本地检查，请重试'}
            </div>
          ) : empty ? (
            <EmptyResult
              message={
                resolved.length
                  ? '所有提醒已处理'
                  : state.proofreadStatus === 'ready'
                    ? '检查完成，未发现问题'
                    : '本地检查未发现问题'
              }
            />
          ) : !visible.length ? (
            <div className='py-8 text-center space-y-3 text-sm text-muted-foreground'>
              <p>
                {state.filter === 'resolved'
                  ? '还没有已处理的提醒'
                  : '这一类没有待处理的问题'}
              </p>
              <Button
                size='sm'
                variant='outline'
                onClick={() => state.setFilter('all')}
              >
                查看全部
              </Button>
            </div>
          ) : (
            <Accordion
              className='mt-2'
              type='single'
              collapsible
              value={state.selectedIssueId ?? ''}
              onValueChange={(value) =>
                value
                  ? state.locate(value)
                  : useResumeCheckStore.setState({ selectedIssueId: null })
              }
            >
              <AnimatePresence initial={false} mode='popLayout'>
                {visible.map((issue) => {
                  // 其余字段只用于确认签名，不是额外缺失的标题。
                  const targetCount = issue.id.startsWith('missing:title:')
                    ? 1
                    : issue.targets.length

                  const targetIndex =
                    issue.id === state.selectedIssueId
                      ? Math.min(
                          state.selectedTargetIndex,
                          Math.max(0, targetCount - 1),
                        )
                      : 0

                  return (
                    <AccordionItem key={issue.id} value={issue.id} asChild>
                      <PresenceDiv
                        className='min-w-0 rounded-xl -mx-2 px-2 @min-[420px]/panel:-mx-3 @min-[420px]/panel:px-3 not-last:border-b-0 data-[state=open]:bg-muted/60 hover:bg-muted/50 motion-safe:transition-colors'
                        initial={reduced ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{
                          opacity: 0,
                          transition: {
                            duration: reduced ? 0 : DURATION.fast,
                            ease: EASE.in,
                          },
                        }}
                        transition={{
                          duration: reduced ? 0 : DURATION.base,
                          ease: EASE.out,
                        }}
                      >
                        <IssueHeading
                          issue={issue}
                          expanded={state.selectedIssueId === issue.id}
                          targetCount={targetCount}
                          targetIndex={targetIndex}
                          disabled={disabled}
                        />
                        <IssueDetails
                          issue={issue}
                          targetCount={targetCount}
                          targetIndex={targetIndex}
                          disabled={disabled}
                          focusRef={focusRef}
                          message={
                            issue.id === state.selectedIssueId
                              ? state.locationMessage
                              : null
                          }
                        />
                      </PresenceDiv>
                    </AccordionItem>
                  )
                })}
              </AnimatePresence>
            </Accordion>
          )}
        </AnimatedContent>
      </div>

      {(ready || state.proofreadStatus === 'running') && (
        <CheckPanelFooter focusRef={focusRef} centered={empty} />
      )}
    </div>
  )
}

export default memo(CheckPanel)
