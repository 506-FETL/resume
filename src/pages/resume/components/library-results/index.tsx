import type { LibrarySelection } from '../../hooks/use-library-selection'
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
import { ErrorBoundary } from 'react-error-boundary'
import { AnimatePresence } from 'motion/react'
import {
  isValidElement,
  useCallback,
  useState,
  type ReactElement,
  type RefObject,
} from 'react'
import { libraryCard } from '../../store/cards'
import { usePreloadedComponent } from '@/hooks/loading/use-preloaded-component'
import { LibraryRowsSkeleton } from '@/flows/resume/first-open/library-skeleton'
import type { ResumeItem } from '@/store/resume-library/items/item'
import { useShallow } from 'zustand/react/shallow'
import type { useJobPreparation } from '../../hooks/use-job-preparation'

type EmptyView = ReactElement | 'search' | 'roots' | 'variants' | null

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
  emptyView,
  labelledBy,
  resumes,
  loading,
  resumeListRef,
  allFilterTriggerRef,
  jobPreparation,
}: {
  id: string
  batch: LibrarySelection
  emptyView: EmptyView
  labelledBy: string
  resumes: ResumeItem[]
  loading: boolean
  resumeListRef: RefObject<HTMLDivElement | null>
  allFilterTriggerRef: RefObject<HTMLButtonElement | null>
  jobPreparation: ReturnType<typeof useJobPreparation>
}) {
  const {
    syncingIds,
    libraryGeneration,
    setLibrarySearchInput,
    setLibraryQuery,
    setLibraryFilter,
  } = useResumeListStore(
    useShallow((s) => ({
      syncingIds: s.syncingIds,
      libraryGeneration: s.libraryGeneration,
      setLibrarySearchInput: s.setLibrarySearchInput,
      setLibraryQuery: s.setLibraryQuery,
      setLibraryFilter: s.setLibraryFilter,
    })),
  )

  const ResumeCard = usePreloadedComponent(libraryCard, resumes.length > 0)
  const shouldReduceMotion = useReducedMotion()
  const emptyLibrary = isValidElement(emptyView)

  // 搜索、排序和实时更新都能让卡片退出当前页，编辑会话不能随卡片卸载。
  const [editing, setEditing] = useState<{
    resume: ResumeItem
    generation: number
  }>()

  const [editOpen, setEditOpen] = useState(false)

  const edit = useCallback(
    (resume: ResumeItem) => {
      setEditing({ resume, generation: libraryGeneration })
      setEditOpen(true)
    },
    [libraryGeneration],
  )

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
      aria-labelledby={emptyLibrary ? undefined : labelledBy}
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
                  onInfo={edit}
                  onDeletedClose={focusResults}
                  job={jobPreparation}
                />
              </PresenceDiv>
            )
          })}

          {emptyView && (
            <PresenceDiv
              key={emptyLibrary ? 'start' : emptyView}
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
                emptyView
              ) : (
                <Empty className='min-h-48 gap-4 px-0'>
                  <EmptyHeader>
                    <EmptyTitle>
                      {emptyView === 'search'
                        ? '未找到匹配的简历'
                        : emptyView === 'variants'
                          ? '还没有可用的岗位版本'
                          : '没有原始简历'}
                    </EmptyTitle>
                  </EmptyHeader>
                  <EmptyContent>
                    {emptyView === 'search' ? (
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
                    ) : (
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
      {ResumeCard && editing && editing.generation === libraryGeneration && (
        <ResumeCard.Dialog
          loadingTitle='编辑信息'
          open={editOpen}
          onClose={() => setEditOpen(false)}
        >
          {(Content, opener) => (
            <Content
              action='编辑信息'
              open={editOpen}
              onOpenChange={setEditOpen}
              resume={editing.resume}
              onCloseAutoFocus={(event) => {
                if (opener?.isConnected && !opener.closest('[inert]')) return

                event.preventDefault()
                focusResults()
              }}
            />
          )}
        </ResumeCard.Dialog>
      )}
    </div>
  )
}
