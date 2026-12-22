import { useSharedLayoutId } from '@/hooks/rendering/use-shared-layout-id'
import type { HistorySelection } from '../../types'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { LayoutGroup } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { HistoryTimelineSkeleton } from '@/app/page-skeletons/history'
import { Button } from '@/components/ui/button'
import {
  DEFAULT_VERSION_FILTER,
  type VersionFilterCriteria,
  isFilterActive,
} from '../../filter'
import { useHistoryMotion } from '../../hooks/use-history-motion'
import useHistoryStore from '../../store'
import HistoryLoadError from '../shared/history-load-error'
import CurrentVersionCard from './current-version-card'
import TimelineEmptyState from './empty-state'
import TimelineLoadingState from './loading-state'
import VersionCard from './version-card'
import TimelinePagination from './pagination'
import VersionFilterBar from './version-filter-bar'

interface HistoryTimelineProps {
  selectedEntry: HistorySelection
  onSelectEntry: (target: HistorySelection, source?: 'arrow-key') => void
}

export default function HistoryTimeline({
  selectedEntry,
  onSelectEntry,
}: HistoryTimelineProps) {
  const resumeId = useHistoryStore((state) => state.resumeId)

  const timelineVersions = useHistoryStore((state) => state.timelineVersions)
  const versionTotal = useHistoryStore((state) => state.versionTotal)
  const matchingVersions = useHistoryStore((state) => state.matchingVersions)
  const versionFilter = useHistoryStore((state) => state.versionFilter)
  const showVersionPage = useHistoryStore((state) => state.showVersionPage)
  const versionsLoaded = useHistoryStore((state) => state.versionsLoaded)
  const versionsLoading = useHistoryStore((state) => state.versionsLoading)
  const versionsError = useHistoryStore((state) => state.versionsError)

  const reloadVersions = useHistoryStore((s) => s.reloadVersions)
  const [filter, setFilter] = useState(versionFilter)
  const { reduceMotion } = useHistoryMotion()
  const layoutId = useSharedLayoutId()
  const scrollRef = useRef<HTMLDivElement>(null)

  const keywordTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )

  useEffect(() => {
    setFilter(DEFAULT_VERSION_FILTER)

    return () => clearTimeout(keywordTimerRef.current)
  }, [resumeId])

  function changeFilter(next: VersionFilterCriteria) {
    clearTimeout(keywordTimerRef.current)
    setFilter(next)

    const apply = () => {
      scrollRef.current?.scrollTo({ left: 0 })
      showVersionPage(next, 0)
    }

    if (next.keyword && next.keyword !== filter.keyword)
      keywordTimerRef.current = setTimeout(apply, 200)
    else apply()
  }

  const hasFilter =
    Boolean(versionFilter.keyword.trim()) || isFilterActive(versionFilter)

  const ids: HistorySelection[] = [
    'current',
    ...timelineVersions.map((v) => v.id),
  ]

  const index = ids.indexOf(selectedEntry)

  const move = (by: number, from?: string) => {
    const start = from ? ids.findIndex((id) => String(id) === from) : index
    const target = ids[start + by]

    if (target === undefined) return

    if (from)
      scrollRef.current
        ?.querySelector<HTMLButtonElement>(`[data-history-entry="${target}"]`)
        ?.focus({ preventScroll: true })

    onSelectEntry(target, from ? 'arrow-key' : undefined)
  }

  useEffect(() => {
    const rail = scrollRef.current
    const node = rail?.querySelector(`[data-history-entry="${selectedEntry}"]`)

    if (!rail || !node) return

    // 仅移动横轴，短屏上避免把整块稿件卷出视口。
    const frame = rail.getBoundingClientRect()
    const item = node.getBoundingClientRect()

    if (item.left >= frame.left && item.right <= frame.right) return

    rail.scrollBy({
      left: item.left - frame.left - (frame.width - item.width) / 2,
      behavior: reduceMotion ? 'instant' : 'smooth',
    })
  }, [selectedEntry, reduceMotion, timelineVersions])

  if (versionTotal === 0 && !versionsError && !hasFilter) return null

  if (!versionsLoaded && !versionsError && versionTotal === null)
    return <HistoryTimelineSkeleton />

  return (
    <section aria-label='版本记录' className='history-timeline'>
      <div className='flex min-h-9 flex-wrap items-center gap-x-1 gap-y-2'>
        <h2 className='mr-1 text-base font-semibold'>版本记录</h2>
        <span
          className='text-xs tabular-nums text-muted-foreground'
          aria-live='polite'
        >
          {hasFilter
            ? matchingVersions !== null && `匹配 ${matchingVersions} 个`
            : versionTotal !== null && `${versionTotal} 个版本`}
        </span>
        <div className='ml-auto flex items-center'>
          <VersionFilterBar criteria={filter} onChange={changeFilter} />
          <span aria-hidden className='mx-1 h-4 w-px bg-border sm:mx-2' />
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='上一项'
            disabled={index <= 0}
            onClick={() => move(-1)}
          >
            <ArrowLeft />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label='下一项'
            disabled={index === ids.length - 1}
            onClick={() => move(1)}
          >
            <ArrowRight />
          </Button>
        </div>
      </div>
      <HistoryLoadError
        error={versionsError}
        retry={reloadVersions}
        loading={versionsLoading}
      />
      <LayoutGroup id={layoutId}>
        <div
          ref={scrollRef}
          className='history-rail'
          aria-busy={versionsLoading}
          onKeyDown={(event) => {
            if (
              !(event.target instanceof HTMLElement) ||
              !event.target.hasAttribute('data-history-entry')
            )
              return
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault()

              move(
                event.key === 'ArrowLeft' ? -1 : 1,
                event.target.dataset.historyEntry,
              )
            }
          }}
        >
          <CurrentVersionCard
            selected={selectedEntry === 'current'}
            onSelectEntry={onSelectEntry}
          />
          {timelineVersions.map((version) => (
            <VersionCard
              key={version.id}
              version={version}
              selected={selectedEntry === version.id}
              onSelectEntry={onSelectEntry}
            />
          ))}
          {!versionsLoaded && !versionsError && <TimelineLoadingState />}
          {hasFilter && versionsLoaded && timelineVersions.length === 0 && (
            <TimelineEmptyState
              onReset={() => changeFilter(DEFAULT_VERSION_FILTER)}
            />
          )}
        </div>
      </LayoutGroup>
      <TimelinePagination
        onNavigate={() => scrollRef.current?.scrollTo({ left: 0 })}
      />
    </section>
  )
}
