import { useTrackerOverview } from '../../hooks/use-tracker-overview'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/features/tracker/types'
import {
  compareBoardJobs,
  projectBoardJob,
} from '@/features/tracker/board-order'
import { useBoardMoves } from './use-board-moves'
import { ColumnHeader } from './column-header'
import { ChevronRight } from 'lucide-react'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { CrossListDragProvider } from '@/components/ui/cross-list-drag'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { BOARD_COLUMNS } from '../../const'
import useTrackerStore from '../../store'
import { resolveTrackerMetricStatus } from '../../utils'
import { BoardCardActions } from './card-actions'
import { BoardColumnDropArea } from './column-drop-area'
import { JobOverlay } from './job-overlay'
import { MoveConfirmation } from './move-confirmation'

const BoardLane = memo(
  BoardColumnDropArea,
  (prev, next) =>
    prev.status === next.status &&
    prev.reduceMotion === next.reduceMotion &&
    prev.highlighted === next.highlighted &&
    shallow(prev.jobs, next.jobs),
)

function renderOverlay(jobId: string, settling: boolean) {
  const job = useTrackerStore.getState().jobs.find((item) => item.id === jobId)

  return job ? <JobOverlay job={job} settling={settling} /> : null
}

function BoardView({
  jobs,
  onBoard,
}: {
  jobs: JobApplication[]
  onBoard: (node: HTMLDivElement | null) => void
}) {
  const {
    filterStatus,
    search,
    company,
    focused,
    archived,
    boardTarget,
    rejectedCollapsed,
    toggleRejectedCollapsed,
  } = useTrackerStore(
    useShallow((state) => ({
      filterStatus: state.filterStatus,
      search: state.searchKeyword,
      company: state.filterCompanyId,
      focused: state.focusedOnly,
      archived: state.showArchived,
      boardTarget: state.boardTarget,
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

  const [folded, setFolded] = useState<Set<ApplicationStatus>>(() => new Set())
  const focusAfterToggleRef = useRef<ApplicationStatus | null>(null)

  const setColumnToggleRef =
    (status: ApplicationStatus) => (element: HTMLButtonElement | null) => {
      if (!element || focusAfterToggleRef.current !== status) return

      focusAfterToggleRef.current = null
      element.focus({ preventScroll: true })

      if (element.closest('[data-stage-column]')) {
        requestAnimationFrame(() =>
          scrollToColumn(status, status === 'rejected'),
        )
      } else
        element.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: 'instant',
        })
    }

  function toggleColumn(status: ApplicationStatus) {
    focusAfterToggleRef.current = status

    if (status === 'rejected') toggleRejectedCollapsed()
    else
      setFolded((previous) => {
        const next = new Set(previous)

        if (next.has(status)) next.delete(status)
        else next.add(status)

        return next
      })
  }

  const boardMoves = useTrackerStore((state) => state.boardMoves)

  const groupedJobs = useMemo(() => {
    const groups = Object.fromEntries(
      BOARD_COLUMNS.map((column) => [column.status, [] as JobApplication[]]),
    ) as Record<ApplicationStatus, JobApplication[]>

    for (const row of jobs) {
      const job = projectBoardJob(row, boardMoves)

      groups[job.status].push(job)
    }

    for (const column of Object.values(groups)) column.sort(compareBoardJobs)

    return groups
  }, [jobs, boardMoves])

  const { move, handleDrop, confirmation } = useBoardMoves(groupedJobs)

  const metricStatus = useMemo(
    () =>
      resolveTrackerMetricStatus(
        jobs,
        boardTarget?.metric ?? null,
        pendingByStage,
      ),
    [jobs, boardTarget, pendingByStage],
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

  // 保存会更新摘要和统计，不能把手动翻过的看板拉回上次快捷定位的位置。
  const locationRequest = useMemo(
    () => ({ filterStatus, search, company, focused, archived, boardTarget }),
    [filterStatus, search, company, focused, archived, boardTarget],
  )

  const positionedRef = useRef<typeof locationRequest | null>(null)

  useEffect(() => {
    if (positionedRef.current === locationRequest) return
    if (target === 'rejected' && useTrackerStore.getState().rejectedCollapsed)
      useTrackerStore.getState().toggleRejectedCollapsed()
    if (target && highlightedStatus)
      setFolded((previous) => {
        if (!previous.has(target)) return previous

        const next = new Set(previous)

        next.delete(target)

        return next
      })
  }, [target, highlightedStatus, boardTarget, locationRequest])

  useEffect(() => {
    if (!target || positionedRef.current === locationRequest) return

    const frame = requestAnimationFrame(() => {
      const board = scrollContainerRef.current

      if (!board) return

      positionedRef.current = locationRequest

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
  }, [
    target,
    highlightedStatus,
    boardTarget,
    groupedJobs,
    scrollToColumn,
    locationRequest,
  ])

  const scrollAreas = [
    {
      ref: scrollContainerRef,
      axis: 'x' as const,
      threshold: 48,
      maxStep: 16,
    },
  ]

  const counts = (status: ApplicationStatus) =>
    complete
      ? groupedJobs[status].length
      : countsBusy || countsError
        ? '—'
        : (visibleStageCounts[status] ?? 0)

  const isFolded = (status: ApplicationStatus) =>
    status === 'rejected' ? rejectedCollapsed : folded.has(status)

  const columns = BOARD_COLUMNS.filter(({ status }) => !isFolded(status))
  const collapsed = BOARD_COLUMNS.filter(({ status }) => isFolded(status))

  return (
    <>
      <BoardCardActions columns={groupedJobs} onMove={move}>
        <CrossListDragProvider
          onDrop={handleDrop}
          scrollAreas={scrollAreas}
          renderOverlay={renderOverlay}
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
                {columns.map(({ status }) => {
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
                      <ColumnHeader
                        status={status}
                        count={counts(status)}
                        onCollapse={() => toggleColumn(status)}
                        collapseRef={setColumnToggleRef(status)}
                      />
                      <BoardLane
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
            {collapsed.length > 0 && (
              <div
                className={cn(
                  'flex shrink-0 gap-3 overflow-x-auto [scrollbar-width:thin]',
                  columns.length > 0 && 'max-w-[40%]',
                )}
              >
                {collapsed.map(({ status, label }) => (
                  <Button
                    key={status}
                    ref={setColumnToggleRef(status)}
                    type='button'
                    variant='ghost'
                    aria-expanded={false}
                    aria-label={
                      '展开' + label + '，' + counts(status) + ' 个职位'
                    }
                    onClick={() => toggleColumn(status)}
                    className='flex h-auto w-11 shrink-0 flex-col justify-start gap-3 rounded-xl bg-muted/65 px-0 py-4 text-muted-foreground hover:bg-muted'
                  >
                    <ChevronRight className='size-4 rotate-180' />
                    <span className='[writing-mode:vertical-rl] text-sm font-medium tracking-wider'>
                      {label}
                    </span>
                    <span className='text-xs tabular-nums'>
                      {counts(status)}
                    </span>
                  </Button>
                ))}
              </div>
            )}
          </div>
        </CrossListDragProvider>
      </BoardCardActions>

      <MoveConfirmation
        {...confirmation}
        scrollContainerRef={scrollContainerRef}
      />
    </>
  )
}

export default memo(BoardView)
