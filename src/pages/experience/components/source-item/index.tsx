import type { RefObject } from 'react'
import { AnimatePresence } from 'motion/react'
import { Trash2 } from 'lucide-react'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { CONTENT_SWITCH } from '@/lib/motion'
import type { ExperienceSource } from '@/modules/experience/contracts/types'
import {
  formatSourceDate,
  STATUS_LABEL,
} from '@/modules/experience/flows/library/utils'
import { cn } from '@/lib/utils'
import { fileMark } from '@/modules/experience/ui/source-icon/file-mark'
import SourceIcon from '@/modules/experience/ui/source-icon'
import { ARCHIVE_FORMAT_NAMES } from '../../const'
import { useExperiencePageStore } from '../../store'
import type { ExperienceView } from '../../types'

export default function SourceItem({
  source,
  view,
  disabled,
  scrollRef,
}: {
  source: ExperienceSource
  view: ExperienceView
  disabled: boolean
  scrollRef: RefObject<HTMLDivElement | null>
}) {
  const compact = view === 'list'
  const { type, label: format, title, suffix } = fileMark(source)
  const excerpt = source.previewText.trim().slice(0, 160)
  const status = source.status !== 'ready' ? STATUS_LABEL[source.status] : null

  const selectionMode = useExperiencePageStore((state) => state.selectionMode)

  const selected = useExperiencePageStore((state) =>
    state.selectedSources.some((item) => item.id === source.id),
  )

  const { toggleSource, requestDelete, select, setListScroll } =
    useExperiencePageStore.getState()

  const reduced = useReducedMotion()

  const label = selectionMode
    ? `${selected ? '取消选择' : '选择'}${source.name}`
    : `打开${source.name}`

  function activate() {
    if (selectionMode) {
      toggleSource(source)

      return
    }

    setListScroll(scrollRef.current?.scrollTop ?? 0)
    select(source.id)
  }

  const action = (
    <div className='mr-1.5 flex size-9 shrink-0 items-center justify-center'>
      <AnimatePresence mode='wait' initial={false}>
        <PresenceDiv
          key={selectionMode ? 'select' : 'delete'}
          className='flex size-9 items-center justify-center'
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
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
          {selectionMode ? (
            <Checkbox
              checked={selected}
              disabled={disabled}
              aria-label={`选择${source.name}`}
              onCheckedChange={() => toggleSource(source)}
            />
          ) : (
            <Button
              type='button'
              variant='ghost'
              size='icon'
              disabled={disabled}
              aria-label={`删除${source.name}`}
              className='text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:ring-inset'
              onClick={() => requestDelete([source])}
            >
              <Trash2 className='size-[15px]' />
            </Button>
          )}
        </PresenceDiv>
      </AnimatePresence>
    </div>
  )

  return (
    <div
      className={cn(
        'flex min-w-0 items-center rounded-lg transition-colors duration-(--ui-motion-fast) hover:bg-muted/55',
        !compact && 'h-full rounded-xl border border-border/80',
        selected && selectionMode && 'bg-muted hover:bg-muted',
      )}
    >
      <Button
        type='button'
        variant='ghost'
        disabled={disabled}
        data-source-id={source.id}
        data-motion={!reduced}
        aria-label={label}
        aria-description={status ?? undefined}
        aria-pressed={selectionMode ? selected : undefined}
        title={source.name}
        onClick={activate}
        className={cn(
          'h-auto min-w-0 flex-1 shrink justify-start gap-3 rounded-[inherit] border-0 px-2 text-left font-normal whitespace-normal hover:bg-transparent focus-visible:ring-inset dark:hover:bg-transparent',
          compact
            ? 'min-h-16 py-2.5 pl-0.5 @min-[600px]/workspace:gap-4 @min-[600px]/workspace:px-3'
            : 'min-h-24 self-stretch py-3 pl-3.5',
        )}
      >
        <SourceIcon type={type} label={format} />
        <span
          className={cn(
            'flex min-w-0 flex-1 flex-col gap-0.5',
            compact &&
              '@min-[600px]/workspace:grid @min-[600px]/workspace:grid-cols-[minmax(0,1fr)_auto] @min-[600px]/workspace:items-center @min-[600px]/workspace:gap-6 @min-[800px]/workspace:grid-cols-[minmax(0,1fr)_6rem_9rem]',
          )}
        >
          <span className='min-w-0'>
            <span className='line-clamp-2 text-sm leading-5 font-medium wrap-anywhere @min-[600px]/workspace:text-[15px]'>
              {title}
              {compact && suffix && (
                <span className='font-normal text-muted-foreground'>
                  {suffix}
                </span>
              )}
            </span>
            {excerpt && (
              <span className='mt-0.5 block truncate text-[13px] text-muted-foreground'>
                {excerpt}
              </span>
            )}
          </span>
          {compact && (
            <span className='hidden text-[13px] text-muted-foreground @min-[800px]/workspace:block'>
              {ARCHIVE_FORMAT_NAMES[type]}
            </span>
          )}
          <span
            className={cn(
              'flex flex-wrap items-center gap-x-2 text-xs leading-5 text-muted-foreground tabular-nums',
              compact &&
                '@min-[600px]/workspace:flex-col @min-[600px]/workspace:items-end @min-[600px]/workspace:text-[13px]',
            )}
          >
            <time dateTime={source.updatedAt}>
              {formatSourceDate(source.updatedAt)}
            </time>
            {status && (
              <span
                className={
                  source.status.includes('failed')
                    ? 'text-destructive'
                    : undefined
                }
              >
                {status}
              </span>
            )}
          </span>
        </span>
      </Button>
      {action}
    </div>
  )
}
