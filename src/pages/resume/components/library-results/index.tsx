import type { LibrarySelection } from '../../hooks/use-library-selection'
import type { OpenCreation } from '@/flows/resume/creation/types'
import { LibraryStart } from '@/flows/resume/first-open/library'
import { libraryLayout } from '@/flows/resume/first-open/library-layout'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE, SPRING, staggerDelay } from '@/lib/motion'
import useResumeListStore from '@/store/resume-library'
import useUserStore from '@/store/user'
import { ErrorBoundary } from 'react-error-boundary'
import { AnimatePresence } from 'motion/react'
import { useCallback, type RefObject } from 'react'
import { libraryCard } from '../../store/cards'
import { usePreloadedComponent } from '@/hooks/loading/use-preloaded-component'
import { LibraryRowsSkeleton } from '@/flows/resume/first-open/library-skeleton'
import type { ResumeItem } from '@/store/resume-library/items/item'
import { useShallow } from 'zustand/react/shallow'
import type { useJobPreparation } from '../../hooks/use-job-preparation'

export function LibraryResults(props: Parameters<typeof Results>[0]) {
  return (
    <ErrorBoundary
      resetKeys={[props.resumes.length > 0]}
      fallbackRender={({ resetErrorBoundary }) => (
        <div className='flex flex-1 flex-col items-center justify-center gap-3'>
          <p role='alert' className='text-sm text-muted-foreground'>
            暂时无法加载简历列表
          </p>
          <Button variant='outline' size='sm' onClick={resetErrorBoundary}>
            重试
          </Button>
        </div>
      )}
    >
      <Results {...props} />
    </ErrorBoundary>
  )
}

function Results({
  id,
  batch,
  emptyLibrary,
  resumes,
  loading,
  loadError,
  resumeListRef,
  allFilterTriggerRef,
  openCreate,
  jobPreparation,
}: {
  id: string
  batch: LibrarySelection
  emptyLibrary: boolean
  resumes: ResumeItem[]
  loading: boolean
  loadError: string | null
  resumeListRef: RefObject<HTMLDivElement | null>
  allFilterTriggerRef: RefObject<HTMLButtonElement | null>
  openCreate: OpenCreation
  jobPreparation: ReturnType<typeof useJobPreparation>
}) {
  const {
    syncingIds,
    libraryQuery,
    filterMode,
    setLibrarySearchInput,
    setLibraryQuery,
    setLibraryFilter,
  } = useResumeListStore(
    useShallow((s) => ({
      syncingIds: s.syncingIds,
      libraryQuery: s.libraryQuery,
      filterMode: s.filterMode,
      setLibrarySearchInput: s.setLibrarySearchInput,
      setLibraryQuery: s.setLibraryQuery,
      setLibraryFilter: s.setLibraryFilter,
    })),
  )

  const ResumeCard = usePreloadedComponent(libraryCard, resumes.length > 0)
  const shouldReduceMotion = useReducedMotion()
  const user = useUserStore((state) => state.currentUser)
  const filtered = filterMode !== 'all'

  const { jobContext, routeJobId, preparingResume, prepareForJob } =
    jobPreparation

  const focusResults = useCallback(
    () =>
      resumeListRef.current?.focus({
        preventScroll: true,
      }),
    [resumeListRef],
  )

  return (
    <div
      id={id}
      ref={resumeListRef}
      role={emptyLibrary ? 'region' : 'tabpanel'}
      aria-label={emptyLibrary ? '创建第一份简历' : undefined}
      aria-labelledby={emptyLibrary ? undefined : `${id}-${filterMode}`}
      tabIndex={-1}
      className={libraryLayout.results}
      aria-busy={loading || (!ResumeCard && resumes.length > 0)}
    >
      {!ResumeCard && resumes.length > 0 && (
        <LibraryRowsSkeleton count={resumes.length} />
      )}
      <div
        className={
          emptyLibrary
            ? libraryLayout.empty
            : resumes.length && ResumeCard
              ? 'resume-gallery'
              : undefined
        }
        inert={(loading && !emptyLibrary) || undefined}
      >
        <AnimatePresence mode='popLayout' initial={false}>
          {resumes.map((resume, index) => {
            if (!ResumeCard) return null

            const isSyncingThis = syncingIds.has(resume.resume_id)

            return (
              <PresenceDiv
                key={resume.resume_id}
                layoutDependency={index}
                className='min-w-0'
                layout={shouldReduceMotion ? false : 'position'}
                initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 5 }}
                animate={{
                  opacity: isSyncingThis ? 0.55 : 1,
                  y: 0,
                  transition: {
                    duration: shouldReduceMotion ? 0 : DURATION.base,
                    ease: EASE.out,
                    delay: shouldReduceMotion
                      ? 0
                      : staggerDelay(Math.min(index, 5), 0.016),
                  },
                }}
                exit={{
                  opacity: 0,
                  y: shouldReduceMotion ? 0 : -4,
                  transition: {
                    duration: shouldReduceMotion ? 0 : DURATION.fast,
                    ease: EASE.out,
                  },
                }}
                transition={{
                  duration: shouldReduceMotion ? 0 : DURATION.base,
                  ease: EASE.out,
                  layout: shouldReduceMotion ? { duration: 0 } : SPRING.layout,
                }}
              >
                <ResumeCard
                  resume={resume}
                  selecting={!!batch.selection}
                  selected={batch.selection?.has(resume.resume_id)}
                  selectionDisabled={isSyncingThis || batch.busy}
                  onSelect={batch.toggle}
                  onDeletedClose={focusResults}
                  preparedForJob={jobContext?.resumeId === resume.resume_id}
                  preparingForJob={
                    preparingResume?.jobId === routeJobId &&
                    preparingResume?.userId === user?.id &&
                    preparingResume?.resumeId === resume.resume_id
                  }
                  prepareDisabled={
                    preparingResume?.jobId === routeJobId &&
                    preparingResume?.userId === user?.id
                  }
                  onPrepareForJob={
                    jobContext?.id === routeJobId && !resume.isOffline
                      ? () => prepareForJob(resume.resume_id)
                      : undefined
                  }
                />
              </PresenceDiv>
            )
          })}

          {resumes.length === 0 &&
            !loadError &&
            (!loading || emptyLibrary) &&
            (emptyLibrary || libraryQuery || filtered) && (
              <PresenceDiv
                key={
                  emptyLibrary ? 'start' : libraryQuery ? 'search' : filterMode
                }
                layout={shouldReduceMotion ? false : 'position'}
                initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  y: shouldReduceMotion ? 0 : -4,
                  transition: {
                    duration: shouldReduceMotion ? 0 : DURATION.fast,
                    ease: EASE.out,
                  },
                }}
                transition={{
                  duration: shouldReduceMotion ? 0 : DURATION.base,
                  ease: EASE.out,
                  layout: shouldReduceMotion ? { duration: 0 } : SPRING.layout,
                }}
                className={emptyLibrary ? libraryLayout.intro : undefined}
              >
                {emptyLibrary ? (
                  <LibraryStart
                    isAuthenticated={Boolean(user)}
                    onCreate={openCreate}
                  />
                ) : (
                  <Empty className='min-h-48 gap-4 px-0'>
                    <EmptyHeader>
                      <EmptyTitle>
                        {libraryQuery
                          ? '未找到匹配的简历'
                          : filterMode === 'variants'
                            ? '还没有可用的岗位版本'
                            : '没有原始简历'}
                      </EmptyTitle>
                    </EmptyHeader>
                    <EmptyContent>
                      {libraryQuery && (
                        <Button
                          variant='outline'
                          onClick={() => {
                            document
                              .getElementById('resume-library-search')
                              ?.focus({ preventScroll: true })

                            setLibrarySearchInput('')
                            setLibraryQuery('')
                          }}
                        >
                          清空搜索
                        </Button>
                      )}
                      {filtered && !libraryQuery && (
                        <Button
                          variant='outline'
                          onClick={() => {
                            allFilterTriggerRef.current?.focus({
                              preventScroll: true,
                            })

                            setLibraryFilter('all')
                          }}
                        >
                          查看全部简历
                        </Button>
                      )}
                    </EmptyContent>
                  </Empty>
                )}
              </PresenceDiv>
            )}
        </AnimatePresence>
      </div>
    </div>
  )
}
