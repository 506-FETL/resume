import { optimizeLayout } from '@/modules/optimization/ui/workspace/layout'
import { useMemo, useRef, useState } from 'react'
import { BookOpenCheck, CheckCheck, FileText, ListChecks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ContentSkeleton } from '@/components/loading-skeleton'
import { OptimizeFindingsSkeleton } from '@/app/page-skeletons/optimize'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { useReviewSource } from '../../hooks/use-review-source'
import useAtsStore from '../../store'
import { EditResume } from '../advanced-tools/presentation/workspace'
import { reviewItems } from '../advanced-tools/formatter/utils'
import { reviewIssues } from './source-document/utils'
import SourceDocument from './source-document'
import { PendingProgress } from './pending-progress'
import FindingItem from './finding-item'

export default function IssueAnalysis() {
  const report = useAtsStore((s) => s.currentAtsConfig)
  const loading = useAtsStore((s) => s.loading)
  const error = useAtsStore((s) => s.loadError)
  const { context, failed, retry } = useReviewSource()
  const reduced = useReducedMotion()
  const compact = useIsMobile(1024)

  const issues = useMemo(
    () => reviewIssues(report?.findings),
    [report?.findings],
  )

  const items = useMemo(
    () =>
      report && context ? reviewItems(report.findings, context.resume) : [],
    [report, context],
  )

  const pending = issues.filter((issue) => !issue.done)
  const done = issues.filter((issue) => issue.done)
  const [showDone, setShowDone] = useState(!pending.length && !!done.length)
  const [selected, setSelected] = useState<string | null>()
  const [pane, setPane] = useState('issues')
  const listRef = useRef<HTMLDivElement>(null)
  const visible = showDone ? done : pending

  const active =
    selected === null
      ? undefined
      : (visible.find((item) => item.id === selected) ?? visible[0])

  const sourceVisible = !compact || pane === 'source'
  const listVisible = !compact || pane === 'issues'
  const sourceOnly = !report && !loading && !error

  const sourceError = failed && (
    <div
      role='alert'
      className='flex flex-wrap items-center justify-center gap-3 p-3 text-sm'
    >
      {context ? '原文更新失败' : '无法读取简历原文'}
      <Button variant='outline' size='sm' onClick={retry}>
        重试
      </Button>
    </div>
  )

  function select(id: string, completed?: boolean) {
    const next = issues.find((issue) => issue.id === id)

    if (!next) return

    setShowDone(completed ?? next.done)
    setSelected(id)
    setPane('issues')

    requestAnimationFrame(() => {
      const el = Array.from(
        listRef.current?.querySelectorAll<HTMLButtonElement>('[data-issue]') ??
          [],
      ).find((item) => item.dataset.issue === id)

      if (!el) return

      el.focus({ preventScroll: true })

      const region = listRef.current!

      const offset =
        el.getBoundingClientRect().top - region.getBoundingClientRect().top

      region.scrollTo({
        top: region.scrollTop + offset,
        behavior: reduced ? 'instant' : 'smooth',
      })
    })
  }

  function switchList(value: string) {
    setShowDone(value === 'done')
    setSelected(undefined)
    listRef.current?.scrollTo({ top: 0 })
  }

  function afterSave() {
    const latest = reviewIssues(
      useAtsStore.getState().currentAtsConfig?.findings,
    )

    const next =
      latest.find((issue) => !issue.done) ??
      latest.find((item) => item.id === active?.id)

    if (next) select(next.id, next.done)
  }

  return (
    <div className='min-w-0 overflow-hidden rounded-xl border bg-card'>
      {report && <PendingProgress report={report} />}
      {compact && !sourceOnly && (
        <Tabs
          value={pane === 'source' ? 'source' : showDone ? 'done' : 'pending'}
          onValueChange={(value) => {
            setPane(value === 'source' ? 'source' : 'issues')

            if (value !== 'source' && showDone !== (value === 'done'))
              switchList(value)
          }}
          className='border-b px-2 pt-1'
        >
          <TabsList
            variant='line'
            aria-label='对照内容'
            className='h-11 w-full'
          >
            <TabsTrigger value='pending' className='px-1 text-[13px]'>
              待处理 {pending.length}
            </TabsTrigger>
            <TabsTrigger value='done' className='px-1 text-[13px]'>
              已处理 {done.length}
            </TabsTrigger>
            <TabsTrigger value='source' className='px-1 text-[13px]'>
              简历原文
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      <div
        className={cn(
          optimizeLayout.analysis,
          sourceOnly ? 'lg:block' : optimizeLayout.height,
        )}
      >
        <section
          aria-label='简历原文'
          className={cn(
            'flex min-h-0 min-w-0 flex-col',
            !sourceVisible && !sourceOnly && 'hidden',
            !sourceOnly && 'lg:border-r',
          )}
        >
          <header
            className={cn(
              'flex min-h-14 shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-5',
              compact && !sourceOnly && 'min-h-11 justify-end',
            )}
          >
            <h3
              className={cn(
                'flex items-center gap-2 text-[15px] font-semibold',
                compact && !sourceOnly && 'sr-only',
              )}
            >
              <FileText className='size-4 text-muted-foreground' />
              简历原文
            </h3>
            {context && <EditResume id={context.resumeId} />}
          </header>
          <div
            className={cn(
              'min-h-0 flex-1 overflow-y-auto bg-muted/60 p-3 sm:p-5',
              compact && !sourceOnly && 'max-h-[70dvh] flex-auto',
            )}
          >
            {sourceError}
            {context ? (
              <SourceDocument
                resume={context.resume}
                active={selected ? active : undefined}
                issues={issues}
                onSelect={select}
                visible={sourceVisible || sourceOnly}
              />
            ) : failed ? null : (
              <ContentSkeleton
                label='正在读取简历原文'
                rows={5}
                className='min-h-64 rounded-sm bg-background p-7'
              />
            )}
          </div>
        </section>
        {!sourceOnly && (
          <section
            id='optimization-findings'
            aria-label='修改建议'
            className={cn(
              'flex min-h-0 min-w-0 flex-col',
              !listVisible && 'hidden',
            )}
          >
            <header className='hidden min-h-14 shrink-0 flex-wrap lg:flex items-center justify-between gap-2 border-b px-4 sm:px-5'>
              <h3 className='hidden items-center gap-2 text-[15px] font-semibold lg:flex'>
                <ListChecks className='size-[17px] text-muted-foreground' />
                修改建议
              </h3>
              {issues.length > 0 && (
                <Tabs
                  value={showDone ? 'done' : 'pending'}
                  onValueChange={switchList}
                >
                  <TabsList className='h-8' aria-label='筛选问题'>
                    <TabsTrigger className='gap-1.5 text-xs' value='pending'>
                      待处理{' '}
                      <span className='tabular-nums'>{pending.length}</span>
                    </TabsTrigger>
                    <TabsTrigger className='gap-1.5 text-xs' value='done'>
                      已处理 <span className='tabular-nums'>{done.length}</span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              )}
            </header>
            <div
              ref={listRef}
              className={cn(
                'min-h-0 flex-1 overflow-y-auto',
                compact && 'max-h-[74dvh] flex-auto',
              )}
            >
              {compact && sourceError}
              {!report && loading ? (
                <OptimizeFindingsSkeleton />
              ) : visible.length === 0 ? (
                <div className='flex min-h-52 flex-col items-center justify-center gap-3 px-5 py-10 text-center text-sm text-muted-foreground'>
                  {showDone || error ? (
                    <BookOpenCheck className='size-6' />
                  ) : (
                    <CheckCheck className='size-6 text-emerald-600' />
                  )}
                  {error && !report
                    ? '暂时无法读取报告'
                    : !issues.length
                      ? '本次检测未发现问题'
                      : showDone
                        ? '还没有已处理的问题'
                        : '已处理全部问题'}
                </div>
              ) : (
                issues.map((issue) => {
                  const changes = items.filter((item) =>
                    issue.finding.fix.suggestions.includes(item.original),
                  )

                  return (
                    <div
                      key={issue.id}
                      hidden={issue.done !== showDone}
                      className='border-b border-border/70 last:border-none'
                    >
                      <FindingItem
                        issue={issue}
                        canApply={!!context && !failed}
                        expanded={active?.id === issue.id}
                        onExpand={(open) => setSelected(open ? issue.id : null)}
                        onSaved={afterSave}
                        stale={changes.some((item) => item.stale)}
                        synced={
                          changes.length > 0 &&
                          changes.every((item) => item.synced && item.ready)
                        }
                      />
                    </div>
                  )
                })
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
