import { decideJobTransition } from '@/modules/tracker/domain/process/workflow'
import { isTerminalStatus } from '@/modules/tracker/domain/process/status'
import { useTrackerOverview } from '../../hooks/use-tracker-overview'
import type { RefCallback } from 'react'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import type { CrossListDropResult } from '@/components/ui/cross-list-drag'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import { StageMark } from '../stage-mark'
import { Button } from '@/components/ui/button'
import { CrossListDragProvider } from '@/components/ui/cross-list-drag'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { BOARD_COLUMNS } from '../../const'
import { isTrackerAccountScopeError } from '@/modules/tracker/store/account-scope'
import useTrackerStore, { getTrackerConflictAction } from '../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { resolveTrackerMetricStatus } from '../../utils'
import { BoardColumnDropArea } from './column-drop-area'
import { JobOverlay } from './job-overlay'
import { MoveConfirmation } from './move-confirmation'

function BoardView({
  jobs,
  onBoard,
}: {
  jobs: JobApplication[]
  onBoard: (node: HTMLDivElement | null) => void
}) {
  const {
    filterStatus,
    boardTarget,
    queryPeriod,
    changeJobStatus,
    rejectedCollapsed,
    toggleRejectedCollapsed,
  } = useTrackerStore(
    useShallow((state) => ({
      filterStatus: state.filterStatus,
      boardTarget: state.boardTarget,
      queryPeriod: state.queryPeriod,
      changeJobStatus: state.changeJobStatus,
      rejectedCollapsed: state.rejectedCollapsed,
      toggleRejectedCollapsed: state.toggleRejectedCollapsed,
    })),
  )

  const {
    visibleStageCounts,
    pendingByStage,
    busy: countsBusy,
    error: countsError,
  } = useTrackerOverview()

  const complete = useTrackerStore((state) => state.scopeComplete)
  const reduceMotion = useReducedMotion()
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  const setBoard = useCallback(
    (element: HTMLDivElement | null) => {
      scrollContainerRef.current = element
      onBoard(element)
    },
    [onBoard],
  )

  const columnElementsRef = useRef<Map<ApplicationStatus, HTMLDivElement>>(
    new Map(),
  )

  const pendingMoveJobIdRef = useRef<string | null>(null)
  const restoreColumnFocusRef = useRef(false)

  const setColumnToggleRef = useCallback(
    (element: HTMLButtonElement | null) => {
      if (!element || !restoreColumnFocusRef.current) return

      restoreColumnFocusRef.current = false
      element.focus({ preventScroll: true })
    },
    [],
  )

  const handleToggleRejected = () => {
    restoreColumnFocusRef.current = true
    toggleRejectedCollapsed()

    if (rejectedCollapsed)
      requestAnimationFrame(() => scrollToColumn('rejected'))
  }

  const focusCancel = useCallback<RefCallback<HTMLButtonElement>>((element) => {
    // ref 在隐藏背景的副作用前挂载，确保焦点先进入确认框。
    element?.focus({ preventScroll: true })
  }, [])

  const [pendingMove, setPendingMove] = useState<{
    jobId: string
    expectedRevision?: number
    newStatus: ApplicationStatus
  } | null>(null)

  const groupedJobs = useMemo(() => {
    const groups = Object.fromEntries(
      BOARD_COLUMNS.map((column) => [column.status, [] as JobApplication[]]),
    ) as Record<ApplicationStatus, JobApplication[]>

    for (const job of jobs) groups[job.status].push(job)

    return groups
  }, [jobs])

  const metricStatus = useMemo(
    () =>
      queryPeriod &&
      resolveTrackerMetricStatus(
        queryPeriod,
        jobs,
        boardTarget?.metric ?? null,
        pendingByStage,
      ),
    [queryPeriod, jobs, boardTarget, pendingByStage],
  )

  const highlightedStatus = boardTarget ? metricStatus : filterStatus

  const firstOccupied = BOARD_COLUMNS.find(
    ({ status }) => groupedJobs[status].length > 0,
  )?.status

  const target = boardTarget ? metricStatus : (filterStatus ?? firstOccupied)

  const scrollToColumn = useCallback(
    (status: ApplicationStatus, immediate = false) => {
      const container = scrollContainerRef.current
      const columnEl = columnElementsRef.current.get(status)

      if (!container || !columnEl) return

      const columnLeft = columnEl.offsetLeft
      const columnRight = columnLeft + columnEl.offsetWidth

      const visible =
        columnLeft >= container.scrollLeft - 1 &&
        columnRight <= container.scrollLeft + container.clientWidth + 1

      // 快速反向时，即使新目标仍可见，也要中止上一次平滑滚动。
      container.scrollTo({
        left: visible ? container.scrollLeft : columnLeft,
        behavior: visible || immediate || reduceMotion ? 'auto' : 'smooth',
      })
    },
    [reduceMotion],
  )

  useEffect(() => {
    if (target === 'rejected' && useTrackerStore.getState().rejectedCollapsed)
      useTrackerStore.getState().toggleRejectedCollapsed()
  }, [target])

  useEffect(() => {
    if (!target) return

    const frame = requestAnimationFrame(() => {
      const board = scrollContainerRef.current

      if (!board) return

      // 手动浏览时保留当前位置，筛选后整屏空列才定位到第一条结果。
      if (!highlightedStatus) {
        for (const [status, column] of columnElementsRef.current) {
          if (
            groupedJobs[status].length &&
            column.offsetLeft >= board.scrollLeft - 1 &&
            column.offsetLeft + column.offsetWidth <=
              board.scrollLeft + board.clientWidth + 1
          )
            return
        }
      }

      scrollToColumn(target, !highlightedStatus)
    })

    return () => cancelAnimationFrame(frame)
  }, [target, highlightedStatus, boardTarget, groupedJobs, scrollToColumn])

  const commitMove = (
    jobId: string,
    newStatus: ApplicationStatus,
    expectedRevision?: number,
  ) => {
    const save = changeJobStatus(jobId, newStatus, {}, expectedRevision).catch(
      (error) => {
        if (!isTrackerAccountScopeError(error))
          toast.error('更新状态失败', {
            description: getTrackerErrorMessage(error),
            action: getTrackerConflictAction(error),
          })
      },
    )

    // 记录投递或恢复可能还在等待草稿保存。不能让拖动预览停留到确认弹窗关闭。
    const job = useTrackerStore.getState().jobs.find((row) => row.id === jobId)

    if (job && decideJobTransition(job, newStatus).kind !== 'change') return

    return save
  }

  const handleDrop = ({ itemId, destinationId }: CrossListDropResult) => {
    const newStatus = destinationId as ApplicationStatus

    const currentJob = useTrackerStore
      .getState()
      .jobs.find((job) => job.id === itemId)

    if (!currentJob || currentJob.status === newStatus) return

    if (isTerminalStatus(newStatus)) {
      pendingMoveJobIdRef.current = itemId

      setPendingMove({
        jobId: itemId,
        newStatus,
        expectedRevision: currentJob.workflow_revision,
      })

      return
    }

    return commitMove(itemId, newStatus, currentJob.workflow_revision)
  }

  const scrollAreas = [
    {
      ref: scrollContainerRef,
      axis: 'x' as const,
      threshold: 120,
      maxStep: 24,
    },
  ]

  const counts = (status: ApplicationStatus) =>
    complete
      ? groupedJobs[status].length
      : countsBusy || countsError
        ? '—'
        : (visibleStageCounts[status] ?? 0)

  const columns = rejectedCollapsed ? BOARD_COLUMNS.slice(0, -1) : BOARD_COLUMNS

  return (
    <>
      <CrossListDragProvider
        onDrop={handleDrop}
        scrollAreas={scrollAreas}
        renderOverlay={(jobId, settling) => {
          const job = useTrackerStore
            .getState()
            .jobs.find((item) => item.id === jobId)

          return job ? <JobOverlay job={job} settling={settling} /> : null
        }}
      >
        <div className='flex min-h-0 min-w-0 flex-1 gap-3'>
          <motion.div
            layoutScroll
            ref={setBoard}
            role='region'
            aria-label='职位看板'
            tabIndex={0}
            className='@container/board scrollbar-thin-subtle relative flex min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
          >
            <div className='flex w-full min-w-0 flex-none items-stretch gap-3 pb-1'>
              {columns.map(({ status, label }) => {
                const highlighted = highlightedStatus === status

                return (
                  <motion.div
                    key={status}
                    data-stage-column={status}
                    aria-current={highlighted || undefined}
                    initial={
                      status === 'rejected' && !reduceMotion
                        ? { opacity: 0 }
                        : false
                    }
                    animate={{ opacity: 1 }}
                    transition={{
                      duration: reduceMotion ? 0 : DURATION.fast,
                      ease: EASE.out,
                    }}
                    ref={(element) => {
                      if (element)
                        columnElementsRef.current.set(status, element)
                      else columnElementsRef.current.delete(status)
                    }}
                    className={cn(
                      'flex min-h-0 w-full min-w-0 shrink-0 flex-col rounded-xl bg-muted/65 transition-colors @min-[436px]/board:w-[calc((100%-12px)/2)] @min-[792px]/board:w-[calc((100%-24px)/3)] @min-[1060px]/board:w-[calc((100%-36px)/4)]',
                      highlighted &&
                        'bg-muted ring-1 ring-inset ring-foreground/20',
                    )}
                    style={{
                      transitionDuration: reduceMotion
                        ? '0s'
                        : DURATION.fast + 's',
                    }}
                  >
                    <div className='flex h-12 shrink-0 items-center gap-2 px-4 text-sm'>
                      <StageMark status={status} />
                      <h3 className='font-semibold'>{label}</h3>
                      <span className='text-[13px] text-muted-foreground tabular-nums'>
                        {counts(status)}
                      </span>
                      {status === 'rejected' && (
                        <Button
                          ref={setColumnToggleRef}
                          variant='ghost'
                          size='icon-sm'
                          aria-label='收起已结束'
                          aria-expanded
                          onClick={handleToggleRejected}
                          className='ml-auto -mr-2'
                        >
                          <ChevronDown className='size-4' />
                        </Button>
                      )}
                    </div>
                    <BoardColumnDropArea
                      status={status}
                      jobs={groupedJobs[status]}
                      highlighted={highlighted}
                      reduceMotion={reduceMotion}
                    />
                  </motion.div>
                )
              })}
            </div>
          </motion.div>
          {rejectedCollapsed && (
            <Button
              ref={setColumnToggleRef}
              type='button'
              variant='ghost'
              aria-expanded={false}
              aria-label={'展开已结束，' + counts('rejected') + ' 个职位'}
              onClick={handleToggleRejected}
              className='flex h-auto w-11 shrink-0 flex-col justify-start gap-3 rounded-xl bg-muted/65 px-0 py-4 text-muted-foreground hover:bg-muted'
            >
              <ChevronRight className='size-4 rotate-180' />
              <span className='[writing-mode:vertical-rl] text-sm font-medium tracking-wider'>
                已结束
              </span>
              <span className='text-xs tabular-nums'>{counts('rejected')}</span>
            </Button>
          )}
        </div>
      </CrossListDragProvider>

      <MoveConfirmation
        pendingMove={pendingMove}
        setPendingMove={setPendingMove}
        scrollContainerRef={scrollContainerRef}
        pendingMoveJobIdRef={pendingMoveJobIdRef}
        focusCancel={focusCancel}
        commitMove={commitMove}
      />
    </>
  )
}

export default memo(BoardView)
