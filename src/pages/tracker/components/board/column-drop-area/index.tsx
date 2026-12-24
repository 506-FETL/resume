import { shallow } from 'zustand/shallow'
import { MoreJobs } from '../../more-jobs'
import { useJobWindow } from '../../../hooks/use-job-window'
import type { RefCallback } from 'react'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import { motion } from 'motion/react'
import { memo, useCallback, useMemo, useRef, useLayoutEffect } from 'react'
import {
  useCrossListContainer,
  useCrossListDragContext,
  useCrossListItem,
} from '@/components/ui/cross-list-drag'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { APPLICATION_STATUS_CONFIG } from '../../../const'
import useTrackerStore from '../../../store'
import { ColumnCard } from '../column-card'

const BoardJobItem = memo(function BoardJobItem({
  job,
  containerId,
  index,
  reduceMotion,
  layoutItems,
}: {
  job: JobApplication
  containerId: ApplicationStatus
  index: number
  reduceMotion: boolean
  layoutItems: readonly unknown[]
}) {
  const { dragging, previewing, settling, getDragProps } = useCrossListItem({
    id: job.id,
    containerId,
    index,
  })

  const selecting = useTrackerStore((state) => state.isSelectMode)
  const itemRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const item = itemRef.current

    return () => {
      // 请求失败跨列回退会重建节点，只接回仍属于这张卡的键盘焦点。
      if (!item || document.activeElement !== item) return

      const board = item.closest('[role="region"]')

      queueMicrotask(() => {
        if (item.isConnected || document.activeElement !== document.body) return

        board
          ?.querySelector<HTMLElement>(
            `[data-motion-drag-item="${CSS.escape(job.id)}"]`,
          )
          ?.focus({ preventScroll: true })
      })
    }
  }, [job.id])

  // 拾取和落位会更新共享上下文，未换位的卡片复用已有布局。
  return useMemo(
    () => (
      <motion.div
        {...(selecting ? { role: 'listitem' } : getDragProps())}
        ref={itemRef}
        layout={reduceMotion || dragging || previewing ? false : 'position'}
        layoutDependency={layoutItems}
        initial={false}
        transition={{
          layout: {
            duration: reduceMotion ? 0 : DURATION.base,
            ease: EASE.out,
          },
        }}
        className={cn(
          'shrink-0 rounded-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          !selecting && 'cursor-grab active:cursor-grabbing',
          // 保留真实节点的指针捕获和键盘焦点，流内只让占位参与布局。
          dragging && 'pointer-events-none absolute inset-x-1 top-0 opacity-0!',
          settling && 'opacity-0!',
        )}
      >
        <ColumnCard job={job} previewing={previewing || dragging} />
      </motion.div>
    ),
    [
      dragging,
      selecting,
      previewing,
      settling,
      job,
      getDragProps,
      reduceMotion,
      layoutItems,
    ],
  )
})

export function BoardColumnDropArea({
  status,
  jobs,
  reduceMotion,
}: {
  status: ApplicationStatus
  jobs: JobApplication[]
  reduceMotion: boolean | null
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const { active: drag, preview, renderOverlay } = useCrossListDragContext()
  const moving = drag ?? preview
  const incoming = moving?.sourceId !== status ? moving?.itemId : undefined
  const { rows, ...page } = useJobWindow(jobs, status, incoming)
  const itemIds = useMemo(() => rows.map((job) => job.id), [rows])

  const { ref: registerContainerRef, destinationIndex } = useCrossListContainer(
    {
      id: status,
      label: APPLICATION_STATUS_CONFIG[status].label,
      itemIds,
      axis: 'y',
      scrollRef,
    },
  )

  const setContainerRef = useCallback<RefCallback<HTMLDivElement>>(
    (element) => {
      scrollRef.current = element
      registerContainerRef(element)
    },
    [registerContainerRef],
  )

  const keyboard = drag?.kind === 'keyboard'
  const removing = drag?.sourceId === status

  const layoutItems = useMemo(
    () => [rows, destinationIndex, removing],
    [rows, destinationIndex, removing],
  )

  useLayoutEffect(() => {
    if (keyboard && destinationIndex !== null)
      slotRef.current?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'instant',
      })
  }, [keyboard, destinationIndex])

  const cards = rows.map((job, index) => (
    <BoardJobItem
      key={job.id}
      job={job}
      containerId={status}
      index={index}
      reduceMotion={Boolean(reduceMotion || keyboard)}
      layoutItems={layoutItems}
    />
  ))

  if (drag && destinationIndex !== null) {
    const source = itemIds.indexOf(drag.itemId)

    const slot =
      destinationIndex + (source >= 0 && source < destinationIndex ? 1 : 0)

    cards.splice(
      slot,
      0,
      <div
        key='drop-slot'
        ref={slotRef}
        data-motion-drag-slot=''
        aria-hidden
        className={cn(
          'pointer-events-none shrink-0 rounded-[14px]',
          keyboard
            ? 'ring-2 ring-ring ring-offset-2'
            : 'bg-foreground/[0.045] dark:bg-foreground/[0.07]',
        )}
        style={{ height: drag.startRect.height }}
      >
        {keyboard && renderOverlay(drag.itemId, true)}
      </div>,
    )
  }

  return (
    <motion.div
      layoutScroll
      ref={setContainerRef}
      role='list'
      aria-label={`${APPLICATION_STATUS_CONFIG[status].label}职位`}
      data-motion-drop-container={status}
      data-motion-project-rows={drag ? '' : undefined}
      className='relative flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-y-contain rounded-b-xl px-1 pt-1 pb-5 transition-[background-color] [overflow-anchor:none] [scrollbar-width:thin]'
      style={{
        transitionDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
        transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
      }}
    >
      <div
        id={`tracker-quick-slot-${status}`}
        className='shrink-0 empty:hidden'
      />
      {cards}
      <MoreJobs {...page} paused={Boolean(moving)} />
    </motion.div>
  )
}

export const BoardLane = memo(
  BoardColumnDropArea,
  (prev, next) =>
    prev.status === next.status &&
    prev.reduceMotion === next.reduceMotion &&
    shallow(prev.jobs, next.jobs),
)
