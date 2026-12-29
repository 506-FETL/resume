import {
  LibraryBodySkeleton,
  LibraryFiltersSkeleton,
} from '@/app/first-open/library-skeleton'
import { SelectionBar, DeleteSelectionDialog } from '../library-selection'
import { useLibrarySelection } from '../../hooks/use-library-selection'
import { JobContextBar } from '@/app/job-context'
import { PageLayout } from '@/components/layout/page-layout'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/modules/resume/contracts/catalog'
import useResumeListStore from '@/modules/resume/library/store'
import { normalizeResumeLibraryQuery } from '@/modules/resume/library/domain/search'
import useUserStore from '@/modules/identity/store'
import { AnimatePresence } from 'motion/react'
import type { MouseEvent } from 'react'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useShallow } from 'zustand/react/shallow'
import { hasAuthCallback } from '@/modules/identity/adapters/callback'
import { isResumeLibrary } from '@/routes/policy'
import { selectResumeLibrary } from '@/routes/resume/library'
import { openLibraryVisit } from '../../store/visit'
import DeferredCreation from '@/modules/resume/creation/components/deferred-creation'
import { useCreationDialog } from '@/modules/resume/creation/hooks/use-creation-dialog'
import { isEmptyLibrary } from '@/modules/resume/library/store/selection/empty'
import HeadBars from '../head-bars'
import { LibraryFilters } from '../library-filters'
import { LibraryPagination } from '../library-pagination'
import { LibraryResults } from '../library-results'
import { libraryLayout } from '@/app/first-open/library-layout'
import { LibraryStart } from '@/app/first-open/library'
import LibrarySearch from '../library-search'
import { LibraryActions } from '../library-dialogs/actions'
import { isVariantSource } from '@/modules/optimization/flows/components/jd-variant/hooks/use-generator'
import { useJobPreparation } from '../../hooks/use-job-preparation'
import type { ResumeItem } from '@/modules/resume/library/store/items/item'

const EMPTY_RESUMES: ResumeItem[] = []
const LOADING_HINT_DELAY_MS = 200

export default function ResumePage() {
  const libraryResultsId = useId()
  const user = useUserStore((state) => state.currentUser)
  const authStatus = useUserStore((state) => state.authStatus)
  const { openCreate, dialogProps } = useCreationDialog()
  const { returnFocusRef } = dialogProps
  const headerRef = useRef<HTMLDivElement>(null)
  const allFilterTriggerRef = useRef<HTMLButtonElement | null>(null)
  const pageTriggerRef = useRef<HTMLButtonElement | null>(null)
  const pageStatusRef = useRef<HTMLSpanElement | null>(null)
  const resumeListRef = useRef<HTMLDivElement | null>(null)
  const batch = useLibrarySelection(resumeListRef)
  const [showLoadingHint, setShowLoadingHint] = useState(false)

  const {
    emptyLibrary,
    queryPending,
    librarySearchCounts,
    libraryFailedPage,
    libraryAccountId: accountId,
    libraryGeneration,
    libraryError: storeError,
    libraryItems: rawResumes,
    libraryLoading: storeLoading,
    libraryPage,
    libraryTotal,
    libraryCounts,
    libraryHasLoaded,
    libraryQuery,
    loadLibraryPage,
    setupRealtimeSubscription,
    filterMode,
  } = useResumeListStore(
    useShallow((s) => ({
      emptyLibrary: isEmptyLibrary(s),
      queryPending:
        normalizeResumeLibraryQuery(s.librarySearchInput) !== s.libraryQuery,
      librarySearchCounts: s.librarySearchCounts,
      libraryFailedPage: s.libraryFailedPage,
      libraryAccountId: s.libraryAccountId,
      libraryGeneration: s.libraryGeneration,
      libraryError: s.libraryError,
      libraryItems: s.libraryItems,
      libraryLoading: s.libraryLoading,
      libraryPage: s.libraryPage,
      libraryTotal: s.libraryTotal,
      libraryCounts: s.libraryCounts,
      libraryHasLoaded: s.libraryHasLoaded,
      libraryQuery: s.libraryQuery,
      loadLibraryPage: s.loadLibraryPage,
      setupRealtimeSubscription: s.setupRealtimeSubscription,
      filterMode: s.filterMode,
    })),
  )

  const accountMatches =
    authStatus !== 'unknown' && accountId === (user?.id ?? null)

  const resumes = accountMatches ? rawResumes : EMPTY_RESUMES
  const loading = !accountMatches || storeLoading || queryPending
  const loadError = accountMatches && !queryPending ? storeError : null
  const isOnline = Boolean(user)
  const showStart = accountMatches && emptyLibrary

  const emptyView = showStart ? (
    <LibraryStart isAuthenticated={isOnline} onCreate={openCreate} />
  ) : loading || loadError || resumes.length ? null : libraryQuery ? (
    'search'
  ) : filterMode === 'all' ? null : (
    filterMode
  )

  const hasResumes =
    accountMatches &&
    (resumes.some(isVariantSource) ||
      Boolean(libraryCounts && libraryCounts.all > libraryCounts.pending))

  const shouldReduceMotion = useReducedMotion()

  useEffect(() => {
    if (!loading) {
      setShowLoadingHint(false)

      return
    }

    const timer = window.setTimeout(
      () => setShowLoadingHint(true),
      LOADING_HINT_DELAY_MS,
    )

    return () => window.clearTimeout(timer)
  }, [loading])

  useEffect(() => {
    if (!isOnline || !accountMatches) return

    return setupRealtimeSubscription()
  }, [isOnline, accountMatches, setupRealtimeSubscription, libraryGeneration])

  const jobPreparation = useJobPreparation(loading)
  const { routeJobId } = jobPreparation

  useEffect(() => {
    if (!isResumeLibrary(window.location.pathname)) return
    if (hasAuthCallback || routeJobId) return openLibraryVisit()

    selectResumeLibrary(true)
  }, [routeJobId])

  const initialLoading = !accountMatches || (storeLoading && !libraryHasLoaded)

  const filtersRef = useCallback((element: HTMLDivElement | null) => {
    if (!element) return

    return () => {
      if (element.contains(document.activeElement))
        resumeListRef.current?.focus({ preventScroll: true })
    }
  }, [])

  const pageCount =
    libraryTotal === null
      ? null
      : Math.max(1, Math.ceil(libraryTotal / RESUME_LIBRARY_PAGE_SIZE))

  useLayoutEffect(() => {
    // 第一份副本写入后，空库引导和原来的导入按钮会一起卸载。
    if (
      !showStart &&
      returnFocusRef.current &&
      !headerRef.current?.contains(returnFocusRef.current)
    )
      returnFocusRef.current =
        headerRef.current?.querySelector<HTMLButtonElement>(
          '[data-create-entry="choose"]',
        ) ?? null
  }, [showStart, returnFocusRef])

  useLayoutEffect(() => {
    pageTriggerRef.current = null
    resumeListRef.current?.scrollTo({ top: 0, behavior: 'instant' })
  }, [libraryQuery, filterMode])

  useLayoutEffect(() => {
    if (loading || !pageTriggerRef.current) return

    if (loadError) {
      const target =
        pageTriggerRef.current.disabled || !pageTriggerRef.current.isConnected
          ? (pageStatusRef.current ?? resumeListRef.current)
          : pageTriggerRef.current

      target?.focus({ preventScroll: true })
    } else {
      resumeListRef.current?.focus({ preventScroll: true })

      resumeListRef.current?.scrollTo({
        top: 0,
        behavior: 'instant',
      })
    }

    pageTriggerRef.current = null
  }, [loading, libraryPage, loadError])

  function changePage(event: MouseEvent<HTMLButtonElement>, page: number) {
    pageTriggerRef.current = event.currentTarget
    loadLibraryPage(page)
  }

  return (
    <>
      <PageLayout className={libraryLayout.page}>
        <div className={libraryLayout.top}>
          <div ref={headerRef} className={libraryLayout.header}>
            <div className='empty:hidden [@media(max-height:500px)]:[&>div]:flex-nowrap [@media(max-height:500px)]:[&_a]:h-9'>
              <JobContextBar />
            </div>
            <HeadBars
              resultsRef={resumeListRef}
              authPending={!accountMatches}
              pending={libraryCounts?.pending ?? 0}
              offlineCount={
                accountMatches && isOnline ? (libraryCounts?.offline ?? 0) : 0
              }
              onCreate={openCreate}
              showTemplates={!showStart && !routeJobId}
              emptyLibrary={showStart}
            />
            {loadError && (
              <div
                role='status'
                className='flex items-center justify-between gap-3 rounded-lg border p-3 text-sm [@media(max-height:500px)]:p-2'
              >
                <span>
                  {resumes.length ? '刷新失败，保留上次数据' : '简历加载失败'}
                </span>
                <Button
                  size='sm'
                  variant='outline'
                  className='[@media(max-height:500px)]:h-9'
                  onClick={(event) =>
                    changePage(event, libraryFailedPage ?? libraryPage)
                  }
                >
                  重试
                </Button>
              </div>
            )}
          </div>
          {initialLoading ? (
            <LibraryFiltersSkeleton />
          ) : (
            !showStart && (
              <div ref={filtersRef} className={libraryLayout.filters}>
                <div className={libraryLayout.tools}>
                  <div
                    hidden={!!batch.selection}
                    className={libraryLayout.search}
                  >
                    <LibrarySearch disabled={!accountMatches} />
                  </div>
                  <SelectionBar
                    state={batch}
                    items={resumes}
                    loading={loading}
                  />
                </div>
                <div className='flex min-w-0 items-center gap-2 sm:shrink-0'>
                  <LibraryFilters
                    disabled={!accountMatches}
                    resultsId={libraryResultsId}
                    allTriggerRef={allFilterTriggerRef}
                    counts={libraryQuery ? librarySearchCounts : libraryCounts}
                  />
                  <div className='flex h-4 w-4 shrink-0 items-center text-muted-foreground'>
                    <AnimatePresence initial={false}>
                      {loading && showLoadingHint && (
                        <PresenceDiv
                          key='library-loading'
                          className='flex'
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{
                            opacity: 0,
                            transition: {
                              duration: shouldReduceMotion ? 0 : DURATION.fast,
                              ease: EASE.out,
                            },
                          }}
                          transition={{
                            duration: shouldReduceMotion ? 0 : DURATION.base,
                            ease: EASE.out,
                          }}
                        >
                          <Spinner
                            className='size-4'
                            aria-label='正在加载简历'
                          />
                        </PresenceDiv>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>
            )
          )}
        </div>

        {initialLoading ? (
          <LibraryBodySkeleton pageCount={pageCount} />
        ) : (
          <>
            <LibraryResults
              key={user?.id ?? 'guest'}
              batch={batch}
              emptyView={emptyView}
              labelledBy={`${libraryResultsId}-${filterMode}`}
              id={libraryResultsId}
              resumes={resumes}
              loading={loading}
              resumeListRef={resumeListRef}
              allFilterTriggerRef={allFilterTriggerRef}
              jobPreparation={jobPreparation}
            />
            <LibraryPagination
              loading={loading || Boolean(loadError && !resumes.length)}
              pageCount={pageCount}
              pageStatusRef={pageStatusRef}
              resultsRef={resumeListRef}
              changePage={changePage}
            />
          </>
        )}
      </PageLayout>

      {batch.rows.length > 0 && <DeleteSelectionDialog state={batch} />}
      <DeferredCreation
        online={isOnline}
        {...dialogProps}
        hasResumes={hasResumes}
      />
      <LibraryActions
        key={user?.id ?? 'guest'}
        creationOpener={returnFocusRef.current}
        resultsRef={resumeListRef}
        jobContext={jobPreparation.jobContext}
        resumes={resumes}
      />
    </>
  )
}
