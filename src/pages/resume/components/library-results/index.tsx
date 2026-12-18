import type { LibrarySelection } from '../../hooks/use-library-selection'
import type { OpenCreation } from '@/features/resume-creation/types'
import { StorageNote } from '@/features/resume-creation/components/storage-note'
import { LibraryRowsSkeleton } from '@/components/resume/library-skeleton'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE, SPRING, staggerDelay } from '@/lib/motion'
import useResumeListStore from '@/store/resume-library'
import useUserStore from '@/store/user'
import { WorkspaceIntro } from '@/components/workspace-intro'
import { Plus, Upload } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useCallback, type RefObject } from 'react'
import ResumeCard from '../../components/resume-card'
import type { ResumeItem } from '@/store/resume-library/item'
import { useShallow } from 'zustand/react/shallow'
import type { useJobPreparation } from '../../hooks/use-job-preparation'
import { resumeIllustration } from './illustration'

export function LibraryResults({
  id,
  batch,
  emptyLibrary,
  resumes,
  initialLoading,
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
  initialLoading: boolean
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
      className='resume-library-scroll relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none'
      aria-busy={loading}
    >
      <div
        className={
          emptyLibrary
            ? 'flex min-h-full flex-col'
            : resumes.length
              ? 'resume-gallery'
              : undefined
        }
        inert={(loading && !initialLoading && !emptyLibrary) || undefined}
      >
        {initialLoading && <LibraryRowsSkeleton />}
        <AnimatePresence mode='popLayout' initial={false}>
          {resumes.map((resume, index) => {
            const isSyncingThis = syncingIds.has(resume.resume_id)

            return (
              <PresenceDiv
                key={resume.resume_id}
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
                className={
                  emptyLibrary
                    ? 'my-auto py-4 pb-[clamp(1rem,14dvh,10rem)] [@media(max-height:500px)]:py-2'
                    : undefined
                }
              >
                {emptyLibrary ? (
                  <WorkspaceIntro
                    illustration={resumeIllustration}
                    title={
                      <h2 className='text-xl font-semibold tracking-tight sm:text-2xl'>
                        开始写第一份简历
                      </h2>
                    }
                  >
                    <div className='flex flex-wrap items-center justify-center gap-2 @xl:justify-start'>
                      <Button size='lg' onClick={openCreate}>
                        <Plus aria-hidden />
                        创建简历
                      </Button>
                      <Button
                        size='lg'
                        variant='outline'
                        onClick={(event) => openCreate(event, 'import')}
                      >
                        <Upload aria-hidden />
                        导入旧简历
                      </Button>
                    </div>
                    {!user && (
                      <div className='mx-auto mt-2 w-fit @xl:mx-0'>
                        <StorageNote online={false} />
                      </div>
                    )}
                  </WorkspaceIntro>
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
