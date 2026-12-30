import { cn } from '@/lib/utils'
import { useSearchParams } from 'react-router-dom'
import { memo, useState, useEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { PageLayout, PageTitle } from '@/components/layout/page-layout'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import {
  BoardView,
  DesktopList,
  FirstJob,
  MobileList,
} from './components/views'
import { TrackerDialogs } from './components/page-dialogs'
import { toast } from 'sonner'
import { useTrackerOverview } from './hooks/use-tracker-overview'
import TrackerHeader from './components/header'
import { TrackerPageState } from './components/page-state'
import {
  TrackerAgendaSkeleton,
  TrackerContentSkeleton,
} from '@/app/page-skeletons/tracker'
import { TRACKER_LAYOUT } from '@/flows/tracker/layout'
import { Agenda } from './components/agenda'
import { DraftRow } from './components/list/draft-row'
import TrackerToolbar from './components/toolbar'
import ViewTransition from './components/view-transition'
import { useTrackerJobs } from './hooks/use-tracker-jobs'
import useTrackerStore, { showFocusedTrackerJobs } from './store'
import { Workspace } from './components/workspace'
import { useVisibleJobs } from './hooks/use-visible-jobs'
import { getTrackerLoadErrorMeta } from '@/modules/tracker/ui/load-error'

function TrackerContent() {
  const {
    extraFilters,
    viewMode: preferredViewMode,
    loading,
    error,
    isInitialized,
    showArchived,
    filterStatus,
    metricFilter,
    searchKeyword,
    filterCompanyId,
    focusedOnly,
  } = useTrackerStore(
    useShallow((state) => ({
      extraFilters: Boolean(state.filterStages.length || state.filterLocation),
      viewMode: state.viewMode,
      loading: state.loading,
      error: state.error,
      isInitialized: state.isInitialized,
      showArchived: state.showArchived,
      filterStatus: state.filterStatus,
      metricFilter: state.metricFilter,
      searchKeyword: state.searchKeyword,
      filterCompanyId: state.filterCompanyId,
      focusedOnly: state.focusedOnly,
    })),
  )

  const [routeParams] = useSearchParams()
  const isMobile = useIsMobile()
  const viewMode = isMobile ? 'list' : preferredViewMode
  const routeJobId = routeParams.get('jobId')
  const routeTab = routeParams.get('tab')
  const routeFocus = routeParams.get('focus')

  useEffect(() => {
    if (routeFocus === '1') showFocusedTrackerJobs()
  }, [routeFocus])

  const openedRouteRef = useRef<string | null>(null)

  useEffect(() => {
    if (!routeJobId) {
      openedRouteRef.current = null

      return
    }

    const store = useTrackerStore.getState()
    const scope = store.accountScope
    const key = JSON.stringify([scope.generation, routeJobId, routeTab])

    if (!scope.userId || openedRouteRef.current === key) return

    const known = store.jobs.find((job) => job.id === routeJobId)

    if (known) {
      openedRouteRef.current = key
      store.openJobDrawer(known)

      return
    }

    let current = true

    store
      .ensureJobLoaded(routeJobId)
      .then(() => {
        const state = useTrackerStore.getState()

        if (!current || state.accountScope !== scope) return

        const job = state.jobs.find((row) => row.id === routeJobId)

        if (job) {
          openedRouteRef.current = key
          state.openJobDrawer(job)
        }
      })
      .catch((error: unknown) => {
        if (current && useTrackerStore.getState().accountScope === scope) {
          const { message, description } = getTrackerLoadErrorMeta(error)

          toast.error(message, { description })
        }
      })

    return () => {
      current = false
    }
  }, [routeJobId, routeTab])

  const { reload } = useTrackerJobs(viewMode)
  const ListView = isMobile ? MobileList : DesktopList
  const busy = !isInitialized && (loading || !error)
  const showRefreshing = useDelayedBusy(isInitialized && loading)

  const visibleJobs = useVisibleJobs()
  const complete = useTrackerStore((state) => state.scopeComplete)
  const overview = useTrackerOverview()

  const noArchives = useTrackerStore(
    (state) => state.historyCounts?.archivedTotal === 0 && !state.countsError,
  )

  const visibleCount = complete
    ? visibleJobs.length
    : overview.busy || overview.error
      ? null
      : filterStatus
        ? (overview.visibleStageCounts[filterStatus] ?? 0)
        : metricFilter
          ? overview.stats[metricFilter]
          : overview.stats.total

  const more = useTrackerStore((state) =>
    Object.values(state.pageMore).some(Boolean),
  )

  const filtering = Boolean(
    extraFilters ||
    filterStatus ||
    metricFilter ||
    focusedOnly ||
    searchKeyword.trim() ||
    filterCompanyId,
  )

  useEffect(() => {
    const { selectedIds } = useTrackerStore.getState()

    if (selectedIds.size === 0) return

    const visibleIds = new Set(visibleJobs.map((job) => job.id))

    const nextSelectedIds = new Set(
      [...selectedIds].filter((id) => visibleIds.has(id)),
    )

    if (nextSelectedIds.size !== selectedIds.size)
      useTrackerStore.setState({ selectedIds: nextSelectedIds })
  }, [visibleJobs])

  const selecting = useTrackerStore((state) => state.isSelectMode)

  const quickBoard = useTrackerStore(
    (state) => viewMode === 'board' && state.quickAdd,
  )

  const [board, setBoard] = useState<HTMLDivElement | null>(null)

  const firstJob =
    !busy &&
    !error &&
    !filtering &&
    !showArchived &&
    !visibleJobs.length &&
    !more &&
    noArchives &&
    !overview.busy &&
    overview.stats.total === 0

  const locating = useTrackerStore((state) =>
    Boolean(state.boardTarget && !state.boardTarget.silent),
  )

  const desktopList = viewMode === 'list' && !isMobile && !firstJob

  // 指定阶段没有匹配职位时，仍保留空列及其高亮。
  const keepBoard = viewMode === 'board' && (filterStatus || locating)

  const state = quickBoard
    ? 'board'
    : firstJob
      ? 'first'
      : busy
        ? 'loading'
        : error && !isInitialized
          ? 'error'
          : visibleJobs.length || more || keepBoard
            ? viewMode
            : filtering
              ? 'filtered'
              : showArchived
                ? 'archived'
                : 'empty'

  const left = (
    <main
      aria-label='职位工作区'
      className={cn(
        '@container/tracker flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background',
        desktopList && 'pl-[7px]',
      )}
    >
      {!firstJob && (
        <TrackerToolbar board={board} visibleCount={visibleCount} />
      )}
      {!firstJob && (error || showRefreshing || loading) && (
        <div className='flex shrink-0 items-center text-xs text-muted-foreground'>
          {(isInitialized || quickBoard) && (
            <>
              <span role='status' className='sr-only'>
                {loading ? '正在刷新职位' : error ? `刷新失败：${error}` : ''}
              </span>
              <AnimatedContent
                className='min-w-0'
                animationKey={
                  error ? 'error' : showRefreshing ? 'refreshing' : 'idle'
                }
              >
                {error ? (
                  <div className='flex min-w-0 flex-wrap items-center gap-2'>
                    <span className='break-words'>
                      刷新失败，仍显示上次结果：{error}
                    </span>
                    <Button
                      variant='ghost'
                      size='sm'
                      className='h-7 px-2 text-xs'
                      onClick={reload}
                      disabled={loading}
                    >
                      重试
                    </Button>
                  </div>
                ) : showRefreshing ? (
                  <span
                    className='inline-flex items-center gap-1.5'
                    aria-hidden
                  >
                    <Spinner className='size-3' aria-hidden />
                    正在刷新职位
                  </span>
                ) : null}
              </AnimatedContent>
            </>
          )}
        </div>
      )}
      {isMobile && busy && !selecting && !showArchived && (
        <TrackerAgendaSkeleton />
      )}
      {isMobile &&
        isInitialized &&
        !selecting &&
        !showArchived &&
        (state === 'board' || state === 'list') && (
          <Agenda
            key={JSON.stringify([
              filterStatus,
              metricFilter,
              focusedOnly,
              filterCompanyId,
              searchKeyword,
            ])}
            jobs={visibleJobs}
          />
        )}
      <div
        className={
          desktopList
            ? '-ml-[7px] flex min-h-0 flex-1 flex-col overflow-y-auto'
            : 'contents'
        }
      >
        {desktopList && (
          <div className='shrink-0 pr-[17px]'>
            <DraftRow />
            <div id='tracker-quick-slot-list' className='pt-3 empty:hidden' />
          </div>
        )}
        <ViewTransition
          id={
            viewMode === 'list' && !firstJob
              ? 'tracker-mobile-results'
              : undefined
          }
          role={viewMode === 'list' && !firstJob ? 'tabpanel' : undefined}
          aria-labelledby={
            viewMode === 'list' && !firstJob
              ? `tracker-filter-${showArchived ? 'archived' : focusedOnly ? 'focused' : metricFilter === 'pending' ? 'pending' : 'all'}`
              : undefined
          }
          animationKey={state}
          className='flex min-h-0 min-w-0 flex-1 flex-col'
        >
          {state === 'first' ? (
            <FirstJob inline />
          ) : state === 'loading' ? (
            <TrackerContentSkeleton viewMode={viewMode} />
          ) : state === 'board' ? (
            <BoardView jobs={visibleJobs} onBoard={setBoard} />
          ) : state === 'list' ? (
            <div
              className={
                isMobile
                  ? 'flex min-h-0 flex-1 flex-col overflow-y-auto'
                  : 'contents'
              }
            >
              <ListView jobs={visibleJobs} />
            </div>
          ) : (
            <TrackerPageState mode={state} onRetry={reload} />
          )}
        </ViewTransition>
      </div>
    </main>
  )

  return (
    <>
      <PageLayout
        workspace
        className={
          isMobile ? 'gap-4 [@media(max-height:500px)]:gap-2' : TRACKER_LAYOUT
        }
      >
        {firstJob && isMobile ? (
          <PageTitle>求职跟进</PageTitle>
        ) : (
          <TrackerHeader jobs={visibleJobs} firstJob={firstJob} />
        )}
        {isMobile ? (
          left
        ) : (
          <Workspace
            view={viewMode}
            jobs={visibleJobs}
            routeJobId={routeJobId}
            firstJob={firstJob}
          >
            {left}
          </Workspace>
        )}
      </PageLayout>
      <TrackerDialogs mobile={isMobile} />
    </>
  )
}

function Tracker() {
  const scope = useTrackerStore((state) => state.accountScope)

  // 账号切换时丢弃局部表单、确认框和退出动画中的旧内容。
  return <TrackerContent key={scope.generation} />
}

export default memo(Tracker)
