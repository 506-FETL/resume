import type { OpenCreation } from '@/features/resume-creation/types'
import { StorageNote } from '@/features/resume-creation/components/storage-note'
import { LibraryRowsSkeleton } from '@/components/resume/library-skeleton'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE, SPRING, staggerDelay } from '@/lib/motion'
import useResumeListStore from '@/store/resume-library'
import useUserStore from '@/store/user'
import { FileText, Plus, Upload } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useCallback } from 'react'
import ResumeCard from '../../components/resume-card'
import type { ResumeItem } from '@/store/resume-library/item'

import { useShallow } from 'zustand/react/shallow'
import type { RefObject } from 'react'
import type { useJobPreparation } from '../../hooks/use-job-preparation'

export function LibraryResults({
  id,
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
      className='relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none [scrollbar-gutter:stable]'
      aria-busy={loading}
    >
      <div inert={(loading && !initialLoading) || undefined}>
        {initialLoading && <LibraryRowsSkeleton />}
        <AnimatePresence mode='popLayout' initial={false}>
          {resumes.map((resume, index) => {
            const isSyncingThis = syncingIds.has(resume.resume_id)

            return (
              <PresenceDiv
                key={resume.resume_id}
                className='min-w-0 border-b border-border/60 last:border-b-0'
                layout={shouldReduceMotion ? false : 'position'}
                initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 8 }}
                animate={{
                  opacity: isSyncingThis ? 0.55 : 1,
                  y: 0,
                  transition: {
                    duration: shouldReduceMotion ? 0 : DURATION.base,
                    ease: EASE.out,
                    delay: shouldReduceMotion
                      ? 0
                      : staggerDelay(Math.min(index, 8)),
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
            !loading &&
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
              >
                <Empty className='min-h-64 gap-6 px-0 py-[clamp(0.5rem,9dvh,6rem)]'>
                  <EmptyHeader>
                    <EmptyMedia variant='icon'>
                      <FileText aria-hidden />
                    </EmptyMedia>
                    <EmptyTitle>
                      {libraryQuery
                        ? '未找到匹配的简历'
                        : emptyLibrary
                          ? '还没有简历'
                          : filterMode === 'variants'
                            ? '还没有可用的岗位版本'
                            : '没有原始简历'}
                    </EmptyTitle>
                  </EmptyHeader>
                  <EmptyContent className='max-w-xs gap-2'>
                    {emptyLibrary && (
                      <>
                        <Button className='h-11 w-full' onClick={openCreate}>
                          <Plus aria-hidden />
                          创建简历
                        </Button>
                        <Button
                          variant='ghost'
                          className='h-11 w-full'
                          onClick={(event) => openCreate(event, 'import')}
                        >
                          <Upload aria-hidden />
                          导入旧简历
                        </Button>
                        <StorageNote online={Boolean(user)} />
                      </>
                    )}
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
              </PresenceDiv>
            )}
        </AnimatePresence>
      </div>
    </div>
  )
}
