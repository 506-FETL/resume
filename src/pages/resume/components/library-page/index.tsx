import {
  LibraryBodySkeleton,
  LibraryFiltersSkeleton,
} from '@/components/resume/library-skeleton'
import { SelectionBar, DeleteSelectionDialog } from '../library-selection'
import { useLibrarySelection } from '../../hooks/use-library-selection'
import { JobContextBar } from '@/components/job-context'
import { PageLayout } from '@/components/layout/page-layout'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { RESUME_LIBRARY_PAGE_SIZE } from '@/lib/supabase/resume/library'
import useResumeListStore from '@/store/resume-library'
import useUserStore from '@/store/user'
import { AnimatePresence } from 'motion/react'
import type { MouseEvent } from 'react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { hasAuthCallback } from '@/lib/auth/recovery-callback'
import { isResumeLibrary, selectResumeLibrary } from '@/routes/library'
import { openLibraryVisit } from '../../store/visit'
import DeferredCreation from '@/features/resume-creation/components/deferred-creation'
import { useCreationDialog } from '@/features/resume-creation/hooks/use-creation-dialog'
import { isEmptyLibrary } from '../../utils'
import HeadBars from '../head-bars'
import { LibraryFilters } from '../library-filters'
import { LibraryPagination } from '../library-pagination'
import { LibraryResults } from '../library-results'
import { libraryLayout } from '@/features/first-resume/library-layout'
import LibrarySearch from '../library-search'
import { LibraryActions } from '../library-dialogs/actions'
import { useJobPreparation } from '../../hooks/use-job-preparation'
import type { ResumeItem } from '@/store/resume-library/item'

const EMPTY_RESUMES: ResumeItem[] = []
const LOADING_HINT_DELAY_MS = 200

export default function ResumePage() {
  const libraryResultsId = useId()
  const user = useUserStore((state) => state.currentUser)
  const authStatus = useUserStore((state) => state.authStatus)
  const { openCreate, dialogProps } = useCreationDialog()
  const allFilterTriggerRef = useRef<HTMLButtonElement | null>(null)
  const pageTriggerRef = useRef<HTMLButtonElement | null>(null)
  const pageStatusRef = useRef<HTMLSpanElement | null>(null)
  const resumeListRef = useRef<HTMLDivElement | null>(null)
  const batch = useLibrarySelection(resumeListRef)
  const [showLoadingHint, setShowLoadingHint] = useState(false)

  const {
    emptyLibrary,
    libraryAccountId: accountId,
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
      libraryAccountId: s.libraryAccountId,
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
  const loading = !accountMatches || storeLoading
  const loadError = accountMatches ? storeError : null
  const isOnline = Boolean(user)
  const showStart = accountMatches && emptyLibrary

  const hasResumes =
    accountMatches &&
    (resumes.some((item) => item.derived_status !== 'generating') ||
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
    if (!isOnline) return

    return setupRealtimeSubscription()
  }, [isOnline, setupRealtimeSubscription, user?.id])

  const jobPreparation = useJobPreparation(loading)
  const { routeJobId } = jobPreparation

  useEffect(() => {
    if (!isResumeLibrary(window.location.pathname)) return
    if (hasAuthCallback || routeJobId) return openLibraryVisit()

    selectResumeLibrary(true)
  }, [routeJobId])

  const initialLoading = loading && (!accountMatches || !libraryHasLoaded)

  const pageCount =
    libraryTotal === null
      ? null
      : Math.max(1, Math.ceil(libraryTotal / RESUME_LIBRARY_PAGE_SIZE))

  useLayoutEffect(() => {
    pageTriggerRef.current = null
    resumeListRef.current?.scrollTo({ top: 0, behavior: 'instant' })
  }, [libraryQuery, filterMode])

  useLayoutEffect(() => {
    if (loading || !pageTriggerRef.current) return

    if (loadError) {
      const target = pageTriggerRef.current.disabled
        ? pageStatusRef.current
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
        <div className='shrink-0 space-y-4 sm:space-y-6 [@media(max-height:500px)]:space-y-1'>
          <div className={libraryLayout.header}>
            <div className='empty:hidden [@media(max-height:500px)]:[&>div]:flex-nowrap [@media(max-height:500px)]:[&_a]:h-9'>
              <JobContextBar />
            </div>
            <HeadBars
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
                  onClick={() => loadLibraryPage(libraryPage)}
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
              <div className='flex min-w-0 flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-between [@media(max-height:500px)]:gap-1'>
                <div className='flex min-w-0 items-center gap-2 sm:gap-3 sm:justify-end sm:flex-1'>
                  <div
                    hidden={!!batch.selection}
                    className='min-w-0 flex-1 sm:max-w-60 lg:max-w-68'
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
                    counts={accountMatches ? libraryCounts : null}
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
          <LibraryBodySkeleton />
        ) : (
          <>
            <LibraryResults
              key={user?.id ?? 'guest'}
              batch={batch}
              emptyLibrary={showStart}
              id={libraryResultsId}
              resumes={resumes}
              loading={loading}
              loadError={loadError}
              resumeListRef={resumeListRef}
              allFilterTriggerRef={allFilterTriggerRef}
              openCreate={openCreate}
              jobPreparation={jobPreparation}
            />
            <LibraryPagination
              loading={loading}
              pageCount={pageCount}
              pageStatusRef={pageStatusRef}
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
        creationOpener={dialogProps.returnFocusRef.current}
        jobPreparation={jobPreparation}
        resumes={resumes}
      />
    </>
  )
}
