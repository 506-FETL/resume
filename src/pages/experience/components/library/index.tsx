import { useEffect, useId, useRef } from 'react'
import type { RefObject } from 'react'
import { AnimatePresence } from 'motion/react'
import { FileStack } from 'lucide-react'
import { LibraryHeader } from '@/features/experience-sources/library-controls'
import { PresenceDiv } from '@/components/motion/presence-item'
import { ExperienceRowsSkeleton } from '@/components/page-skeletons/experience'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyContent,
  EmptyMedia,
} from '@/components/ui/empty'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { CONTENT_SWITCH } from '@/lib/motion'
import {
  EXPERIENCE_LIBRARY_CLASS,
  EXPERIENCE_HEADER_CLASS,
} from '@/features/experience-sources/appearance'
import { useExperienceList } from '../../hooks/use-experience-list'
import { DeferredExperienceUploadDialog } from '@/features/experience-sources/deferred-upload-dialog'
import { useExperiencePageStore } from '../../store'
import LibraryToolbar from '../library-toolbar'
import LibrarySelection from '../library-selection'
import DeleteSourcesDialog from '../delete-sources-dialog'
import { LibraryRows } from '../library-rows'

export default function ExperienceLibrary({
  scrollRef,
}: {
  scrollRef: RefObject<HTMLDivElement | null>
}) {
  const query = useExperiencePageStore((state) => state.query)
  const filter = useExperiencePageStore((state) => state.filter)
  const offset = useExperiencePageStore((state) => state.offset)
  const view = useExperiencePageStore((state) => state.view)
  const selectionMode = useExperiencePageStore((state) => state.selectionMode)
  const deleting = useExperiencePageStore((state) => state.deleting)

  const hasSelection = useExperiencePageStore(
    (state) => !!state.selectedSources.length,
  )

  const resultsId = useId()
  const { setOffset, openUpload } = useExperiencePageStore.getState()

  const { page, error, loading, retry } = useExperienceList()
  const reduced = useReducedMotion()

  const snapshotRef = useRef<{
    page: NonNullable<typeof page>
    offset: number
    query: string
    filter: typeof filter
  } | null>(null)

  const focusPageRef = useRef(false)
  const visitedSourcesRef = useRef(new Set<string>())

  if (page) snapshotRef.current = { page, offset, query, filter }

  const displayed = snapshotRef.current
  const sameFilters = displayed?.query === query && displayed.filter === filter
  const items = displayed?.page.items ?? []
  const filtered = !!query.trim() || filter !== 'all'
  const unresolved = !page && (loading || !!error)

  const empty =
    !!page && !items.length && !error && !loading && !deleting && !hasSelection

  const firstUse = empty && !filtered && page?.total === 0 && !selectionMode

  useEffect(() => {
    focusPageRef.current = false
  }, [query, filter])

  useEffect(() => {
    if (error) focusPageRef.current = false
    if (!page || loading || error || deleting) return
    if (page.items.length === 0 && offset > 0) {
      setOffset(Math.max(0, Math.floor((page.total - 1) / 10) * 10))

      return
    }
    if (focusPageRef.current && page.items.length) {
      focusPageRef.current = false

      if (scrollRef.current) scrollRef.current.scrollTop = 0

      scrollRef.current
        ?.querySelector<HTMLButtonElement>(
          `[data-source-id="${CSS.escape(page.items[0].id)}"]`,
        )
        ?.focus({ preventScroll: true })
    }
  }, [page, loading, error, deleting, offset, setOffset, scrollRef])

  useEffect(() => {
    page?.items.forEach((source) => visitedSourcesRef.current.add(source.id))
  }, [page])

  function clearFilters() {
    document
      .querySelector<HTMLButtonElement>('[data-experience-all]')
      ?.focus({ preventScroll: true })

    useExperiencePageStore.setState({
      query: '',
      filter: 'all',
      offset: 0,
      selectedSources: [],
    })
  }

  function changePage(nextOffset: number) {
    focusPageRef.current = true

    if (nextOffset === offset) retry()
    else setOffset(nextOffset)
  }

  const count = firstUse ? null : error ? (
    <span className='sr-only'>
      {displayed
        ? `上次读取到 ${displayed.page.total} 份资料`
        : '资料数量暂不可用'}
    </span>
  ) : page ? (
    <span>
      {filtered && (
        <span className='@max-[345px]/workspace:sr-only'>找到 </span>
      )}
      {page.total} 份<span className='sr-only'>资料</span>
    </span>
  ) : displayed ? (
    <span className='sr-only'>正在更新资料</span>
  ) : undefined

  return (
    <div className={EXPERIENCE_LIBRARY_CLASS}>
      <div className={EXPERIENCE_HEADER_CLASS}>
        <LibraryHeader
          count={count}
          disabled={deleting}
          onPreload={DeferredExperienceUploadDialog.preload}
          onUpload={openUpload}
        />
        {!firstUse && (
          <div>
            <LibraryToolbar
              resultsId={resultsId}
              canSelect={!!items.length && !unresolved}
            />
            <LibrarySelection
              sources={items}
              disabled={unresolved || loading}
            />
          </div>
        )}
      </div>
      {error && (
        <div
          role='alert'
          className='flex shrink-0 flex-wrap items-center gap-3 text-sm'
        >
          <p className='min-w-0 flex-1 text-destructive'>
            {error}
            {displayed && !page ? ' 下面保留上次读取的结果。' : ''}
          </p>
          <Button variant='outline' size='sm' onClick={retry}>
            重新读取
          </Button>
        </div>
      )}
      <div
        ref={scrollRef}
        id={resultsId}
        role={firstUse ? undefined : 'tabpanel'}
        aria-labelledby={firstUse ? undefined : resultsId + '-' + filter}
        data-experience-library-scroll
        aria-busy={loading || deleting}
        className='relative min-h-0 flex-1 scroll-pt-11 overflow-y-auto px-0.5 @min-[800px]/workspace:scroll-pt-0 [scrollbar-gutter:stable]'
      >
        {!displayed && !error ? (
          <ExperienceRowsSkeleton view={view} />
        ) : (
          <AnimatePresence mode='wait' initial={false}>
            {empty ? (
              <PresenceDiv
                key='empty'
                initial={{ opacity: 0, y: reduced ? 0 : 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  transition: {
                    ...CONTENT_SWITCH.exit,
                    duration: reduced ? 0 : CONTENT_SWITCH.exit.duration,
                  },
                }}
                transition={{
                  ...CONTENT_SWITCH.enter,
                  duration: reduced ? 0 : CONTENT_SWITCH.enter.duration,
                }}
              >
                <Empty className='min-h-64 py-10'>
                  <EmptyHeader>
                    <EmptyMedia variant='icon'>
                      <FileStack />
                    </EmptyMedia>
                    <EmptyTitle>
                      {filtered ? '没有找到符合条件的资料' : '还没有职业档案'}
                    </EmptyTitle>
                  </EmptyHeader>
                  {filtered && (
                    <EmptyContent>
                      <Button variant='outline' onClick={clearFilters}>
                        清除筛选
                      </Button>
                    </EmptyContent>
                  )}
                </Empty>
              </PresenceDiv>
            ) : (
              <PresenceDiv
                key={view}
                data-experience-view={view}
                className='relative'
                initial={{ opacity: 0, y: reduced ? 0 : 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  transition: {
                    ...CONTENT_SWITCH.exit,
                    duration: reduced ? 0 : CONTENT_SWITCH.exit.duration,
                  },
                }}
                transition={{
                  ...CONTENT_SWITCH.enter,
                  duration: reduced ? 0 : CONTENT_SWITCH.enter.duration,
                }}
              >
                <LibraryRows
                  items={items}
                  view={view}
                  disabled={unresolved || deleting}
                  visitedSourcesRef={visitedSourcesRef}
                  scrollRef={scrollRef}
                />
              </PresenceDiv>
            )}
          </AnimatePresence>
        )}
      </div>
      {displayed && (displayed.page.total > 10 || displayed.offset > 0) && (
        <footer className='flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground'>
          <p>
            第 {Math.floor(displayed.offset / 10) + 1} 页 ·{' '}
            {displayed.offset + 1}–
            {displayed.offset + displayed.page.items.length} /{' '}
            {displayed.page.total}
          </p>
          <div className='flex gap-1'>
            <Button
              size='sm'
              variant='ghost'
              disabled={
                loading || deleting || !sameFilters || displayed.offset === 0
              }
              onClick={() => changePage(Math.max(0, displayed.offset - 10))}
            >
              上一页
            </Button>
            <Button
              size='sm'
              variant='ghost'
              disabled={
                loading || deleting || !sameFilters || !displayed.page.hasMore
              }
              onClick={() => changePage(displayed.offset + 10)}
            >
              下一页
            </Button>
          </div>
        </footer>
      )}
      <DeleteSourcesDialog />
    </div>
  )
}
