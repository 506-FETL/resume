import { MoreJobs } from '../../more-jobs'
import { useJobWindow } from '../../../hooks/use-job-window'
import type { RefCallback } from 'react'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/features/tracker/types'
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
        {...getDragProps()}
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
          'shrink-0 cursor-grab rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:cursor-grabbing',
          // 保留真实节点的指针捕获和键盘焦点，流内只让占位参与布局。
          dragging &&
            'pointer-events-none absolute inset-x-2.5 top-0 opacity-0!',
          settling && 'opacity-0!',
        )}
      >
        <ColumnCard job={job} previewing={previewing || dragging} />
      </motion.div>
    ),
    [
      dragging,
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
  highlighted,
  reduceMotion,
}: {
  status: ApplicationStatus
  jobs: JobApplication[]
  highlighted: boolean
  reduceMotion: boolean | null
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const { active: drag, preview, renderOverlay } = useCrossListDragContext()
  const moving = drag ?? preview
  const incoming = moving?.sourceId !== status ? moving?.itemId : undefined
  const { rows, ...page } = useJobWindow(jobs, status, incoming)
  const itemIds = useMemo(() => rows.map((job) => job.id), [rows])

  const {
    ref: registerContainerRef,
    active,
    destinationIndex,
  } = useCrossListContainer({
    id: status,
    label: APPLICATION_STATUS_CONFIG[status].label,
    itemIds,
    axis: 'y',
    scrollRef,
  })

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
          'pointer-events-none shrink-0 rounded-lg',
          keyboard
            ? 'ring-2 ring-ring ring-offset-2'
            : 'grid place-items-center border border-dashed border-primary/35 bg-primary/5 text-sm text-muted-foreground',
        )}
        style={{ height: drag.startRect.height }}
      >
        {keyboard
          ? renderOverlay(drag.itemId, true)
          : !rows.length && '移到' + APPLICATION_STATUS_CONFIG[status].label}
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
      className={cn(
        'relative flex min-h-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto overscroll-y-contain rounded-b-xl px-2.5 pt-px pb-3 transition-[background-color,box-shadow] [overflow-anchor:none] [scrollbar-width:thin]',
        active && 'bg-primary/5',
        highlighted && !active && 'bg-foreground/[0.015]',
      )}
      style={{
        boxShadow: active
          ? 'inset 0 0 0 1px color-mix(in oklab, var(--primary) 30%, transparent)'
          : 'inset 0 0 0 1px transparent',
        transitionDuration: `${reduceMotion ? 0 : DURATION.fast}s`,
        transitionTimingFunction: `cubic-bezier(${EASE.out.join(',')})`,
      }}
    >
      {cards}
      <MoreJobs {...page} paused={Boolean(moving)} />
    </motion.div>
  )
}
