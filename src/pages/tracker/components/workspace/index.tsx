import { AnimatePresence } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { createDeferredComponent } from '@/components/deferred-content'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Skeleton } from '@/components/ui/skeleton'
import type { JobApplication, ViewMode } from '@/modules/tracker/contracts/jobs'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { TRACKER_SEARCH_INPUT_ID } from '../../const'
import { useSortedJobs } from '../../hooks/use-sorted-jobs'
import useTrackerStore from '../../store'
import { loadAddJob } from '../drawer/add-job/load'

function Loading() {
  return (
    <div aria-label='正在加载职位面板' role='status' className='space-y-5 p-6'>
      <div className='flex items-center gap-4'>
        <Skeleton className='size-10' />
        <div className='flex flex-1 flex-col gap-2'>
          <Skeleton className='h-6 w-3/5' />
          <Skeleton className='h-3 w-2/5' />
        </div>
      </div>
      <Skeleton className='h-5 w-full' />
      <Skeleton className='h-8 w-4/5' />
      <Skeleton className='h-40 w-full' />
    </div>
  )
}

const Detail = createDeferredComponent<{
  embedded: ViewMode
  expanded: boolean
  onToggleExpand?: () => void
}>(() => import('../drawer'), '职位详情', <Loading />, { wrapFallback: false })

const Add = createDeferredComponent<{
  embedded: ViewMode
  quick?: ViewMode
}>(loadAddJob, '新增职位', ({ quick }) => (quick ? null : <Loading />), {
  wrapFallback: false,
  revealOnLoad: true,
})

function ListSelection({ jobs }: { jobs: JobApplication[] }) {
  const { displayJobs } = useSortedJobs(jobs)
  const first = displayJobs[0]
  const enteredRef = useRef(false)
  const current = useTrackerStore((state) => state.selectedJob?.id)

  const ready = useTrackerStore(
    (state) =>
      state.isInitialized &&
      !state.loading &&
      !state.isSelectMode &&
      !state.addDrawerOpen,
  )

  useEffect(() => {
    if (!ready || !first) return

    const store = useTrackerStore.getState()
    const found = jobs.find((job) => job.id === current)
    const initial = !enteredRef.current

    enteredRef.current = true

    if (found && (!initial || store.drawerOpen)) return

    store.openJobDrawer(found ?? first)
  }, [current, first, jobs, ready])

  return null
}

function usePanelFocus() {
  const openerRef = useRef<HTMLElement | null>(null)
  const addOpenerRef = useRef<HTMLElement | null>(null)

  useEffect(
    () =>
      useTrackerStore.subscribe((state, previous) => {
        const element = document.activeElement

        if (element instanceof HTMLElement && element !== document.body) {
          if (state.addDrawerOpen && !previous.addDrawerOpen)
            addOpenerRef.current = element
          if (
            state.drawerWorkflowRead !== previous.drawerWorkflowRead &&
            state.selectedJob
          )
            openerRef.current = element
        }

        const closedAdd = !state.addDrawerOpen && previous.addDrawerOpen

        const closedJob =
          !state.drawerOpen &&
          previous.drawerOpen &&
          state.selectedJob?.id === previous.selectedJob?.id

        if (!closedAdd && !closedJob) return
        if (
          state.accountScope !== previous.accountScope ||
          state.viewMode !== previous.viewMode
        )
          return

        const target = closedAdd ? addOpenerRef.current : openerRef.current

        requestAnimationFrame(() => {
          const latest = useTrackerStore.getState()

          if (
            latest.addDrawerOpen ||
            (!closedAdd && latest.drawerOpen) ||
            state.accountScope !== latest.accountScope
          )
            return

          const active = document.activeElement

          if (active !== element && active !== document.body) return

          const fallback = document.getElementById(
            closedAdd ? 'tracker-add-job' : TRACKER_SEARCH_INPUT_ID,
          )

          const focus =
            target?.isConnected && !target.closest('[inert]')
              ? target
              : fallback

          focus?.focus({ preventScroll: true })
        })
      }),
    [],
  )
}

export function Workspace({
  children,
  view,
  jobs,
  routeJobId,
  firstJob,
}: {
  children: ReactNode
  view: ViewMode
  jobs: JobApplication[]
  routeJobId: string | null
  firstJob: boolean
}) {
  const reduce = useReducedMotion()
  const [expanded, setExpanded] = useState(false)

  const [detail, add, quick, selecting] = useTrackerStore(
    useShallow((state) => [
      state.drawerOpen && Boolean(state.selectedJob),
      state.addDrawerOpen,
      state.quickAdd,
      state.isSelectMode,
    ]),
  )

  const list = view === 'list'
  const fullAdd = add && !quick
  const showDetail = detail && !fullAdd && !selecting
  const split = !firstJob && (fullAdd || showDetail || list)
  const boardDetail = !list && showDetail
  const wide = boardDetail && expanded

  usePanelFocus()

  useEffect(() => {
    if (!detail || list) setExpanded(false)
  }, [detail, list])

  return (
    <div
      className={cn(
        'relative flex min-h-0 min-w-0 flex-1 overflow-hidden',
        list && split && '-ml-[7px]',
        // 让详情滚动条使用页面的右边距，不改变看板和详情的可用宽度。
        boardDetail &&
          '-mr-(--detail-gutter) pr-(--detail-gutter) [--detail-gutter:--spacing(5)]',
        !list &&
          split &&
          (boardDetail && !wide
            ? '@min-[44rem]/workspace:[--tracker-board-inset:12px] @min-[44rem]/workspace:[--tracker-column-gap:10px]'
            : '@min-[44rem]/workspace:[--tracker-board-inset:24px]'),
      )}
      onKeyDown={(event) => {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          !event.currentTarget.contains(event.target as Node)
        )
          return

        const store = useTrackerStore.getState()

        if (store.isSelectMode) store.exitSelectMode()
        else if (add) store.closeAddDrawer()
        else if (wide) setExpanded(false)
        else if (detail) store.closeJobDrawer()
      }}
    >
      {list && !routeJobId && !firstJob && <ListSelection jobs={jobs} />}
      {children}
      {add && quick && <Add embedded={view} quick={view} />}
      <AnimatePresence initial={false} mode='popLayout'>
        {split && (
          <PresenceDiv
            key='side'
            initial={reduce ? false : { opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{
              opacity: 0,
              x: reduce ? 0 : 10,
              transition: { duration: reduce ? 0 : DURATION.fast },
            }}
            transition={{
              duration: reduce ? 0 : DURATION.base,
              ease: EASE.out,
            }}
            className={cn(
              'min-h-0 min-w-0 shrink-0 overflow-hidden border-l bg-background',
              list && 'w-[calc(100%-clamp(300px,29cqi,380px)-7px)]',
              !list && fullAdd && 'w-[clamp(380px,35.75%,468px)] max-w-[63%]',
              boardDetail &&
                'overflow-visible @max-[44rem]/workspace:pr-(--detail-gutter)',
              boardDetail &&
                !wide &&
                'w-[clamp(408px,41.5%,488px)] max-w-[calc(100%-320px)] @min-[44rem]/workspace:[--tracker-section-gap:24px]',
              wide && 'w-[min(900px,67%)] max-w-[70%]',
              !reduce &&
                'transition-[width] duration-(--ui-motion-base) ease-(--ui-motion-enter-ease)',
              '@max-[44rem]/workspace:absolute @max-[44rem]/workspace:inset-0 @max-[44rem]/workspace:z-20 @max-[44rem]/workspace:w-full @max-[44rem]/workspace:max-w-none',
              !showDetail && !fullAdd && '@max-[44rem]/workspace:hidden',
            )}
          >
            {fullAdd ? (
              <Add embedded={view} />
            ) : showDetail ? (
              <Detail
                embedded={view}
                expanded={wide}
                onToggleExpand={
                  list ? undefined : () => setExpanded((value) => !value)
                }
              />
            ) : (
              <div className='grid h-full place-items-center text-sm text-muted-foreground'>
                {selecting ? '选择要批量处理的职位' : '选择职位查看详情'}
              </div>
            )}
          </PresenceDiv>
        )}
      </AnimatePresence>
    </div>
  )
}
