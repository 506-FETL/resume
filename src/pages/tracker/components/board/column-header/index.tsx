import type { RefCallback } from 'react'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import {
  CheckSquare,
  ChevronDown,
  Ellipsis,
  PanelRightClose,
  Plus,
  X,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { isTrackerAccountScopeError } from '@/store/tracker/account-scope'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { APPLICATION_STATUS_CONFIG } from '../../../const'
import useTrackerStore from '../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { STAGE_ICON } from '../../drawer/stage-menu/const'

interface ColumnHeaderProps {
  status: ApplicationStatus
  count: number | string
  jobs?: JobApplication[]
  onCollapse: () => void
  collapseRef?: RefCallback<HTMLButtonElement>
}

export function ColumnHeader({
  status,
  count,
  jobs = [],
  onCollapse,
  collapseRef,
}: ColumnHeaderProps) {
  const archived = useTrackerStore((state) => state.showArchived)
  const selecting = useTrackerStore((state) => state.isSelectMode)

  const adding = useTrackerStore(
    (state) => state.quickAdd && state.addInitialStatus === status,
  )

  const selectedCount = useTrackerStore((state) =>
    state.isSelectMode
      ? jobs.reduce((n, row) => n + Number(state.selectedIds.has(row.id)), 0)
      : 0,
  )

  const all = selectedCount > 0 && selectedCount === count
  const [busy, setBusy] = useState(false)
  const showBusy = useDelayedBusy(busy)
  const collapseAfterCloseRef = useRef(false)
  const reduce = useReducedMotion()
  const label = APPLICATION_STATUS_CONFIG[status].label
  const Icon = STAGE_ICON[status]
  const rejected = status === 'rejected'
  const duration = reduce ? '0s' : DURATION.fast + 's'

  async function selectColumn() {
    const store = useTrackerStore.getState()

    if (all) {
      store.selectBoardJobs(
        jobs.map((job) => job.id),
        false,
      )

      return
    }

    setBusy(true)

    try {
      await store.selectColumn(status)

      if (!store.isSelectMode && useTrackerStore.getState().isSelectMode)
        requestAnimationFrame(() =>
          document
            .getElementById('tracker-column-select-' + status)
            ?.focus({ preventScroll: true }),
        )
    } catch (error) {
      if (!isTrackerAccountScopeError(error))
        toast.error('选择职位失败', {
          description: getTrackerErrorMessage(error),
        })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className='flex h-12 shrink-0 items-center gap-2 border-b pl-[3px] text-[15px] transition-colors group-aria-[current=true]/column:border-foreground @max-[198px]/column:gap-1 @max-[198px]/column:text-sm'
      style={{ transitionDuration: duration }}
    >
      <Icon
        aria-hidden
        className='size-4 shrink-0 @max-[162px]/column:hidden'
        strokeWidth={1.8}
      />
      <h3 className='shrink-0 font-semibold'>{label}</h3>
      <span className='truncate text-[13px] text-muted-foreground tabular-nums'>
        {count}
      </span>
      <div className='ml-auto flex shrink-0 items-center'>
        {selecting && (
          <label
            className={cn(
              'mr-2 flex h-10 cursor-pointer items-center gap-2 text-[13px] text-muted-foreground',
              selectedCount > 0 && 'text-foreground',
            )}
          >
            {showBusy ? (
              <Spinner />
            ) : (
              <span className='@max-[190px]/column:sr-only'>
                {all ? '取消全选' : '全选'}
              </span>
            )}
            <Checkbox
              id={'tracker-column-select-' + status}
              ref={collapseRef}
              aria-label={(all ? '取消全选' : '全选') + label + '职位'}
              checked={all || (selectedCount ? 'indeterminate' : false)}
              disabled={busy || count === 0}
              aria-busy={busy}
              onCheckedChange={selectColumn}
              className='cursor-pointer border-muted-foreground/60'
            />
          </label>
        )}
        {!archived && !selecting && (
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={
              adding ? '收起' + label + '快记' : '在' + label + '新增职位'
            }
            aria-expanded={adding}
            aria-controls={`tracker-quick-slot-${status}`}
            className='size-7 text-muted-foreground [@media(pointer:coarse)]:size-11'
            style={{ transitionDuration: duration }}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true })

              const store = useTrackerStore.getState()

              if (adding) store.closeAddDrawer()
              else store.openQuickAdd(status)
            }}
          >
            {adding ? <X /> : <Plus />}
          </Button>
        )}
        {!selecting && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                ref={rejected ? undefined : collapseRef}
                data-board-column-menu
                variant='ghost'
                size='icon-sm'
                aria-label={label + '列操作'}
                aria-busy={busy}
                className='size-7 text-muted-foreground [@media(pointer:coarse)]:size-11'
              >
                {showBusy ? <Spinner /> : <Ellipsis />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align='end'
              className='w-40'
              style={{
                animationDuration: duration,
                animationTimingFunction:
                  'cubic-bezier(' + EASE.out.join(',') + ')',
              }}
              onCloseAutoFocus={(event) => {
                if (!collapseAfterCloseRef.current) return

                event.preventDefault()
                collapseAfterCloseRef.current = false
                onCollapse()
              }}
            >
              <DropdownMenuItem
                disabled={count === 0 || busy}
                onSelect={selectColumn}
              >
                <CheckSquare />
                选择本列职位
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={adding}
                onSelect={() => {
                  collapseAfterCloseRef.current = true
                }}
              >
                <PanelRightClose />
                收起此列
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {rejected && !selecting && (
          <Button
            ref={collapseRef}
            variant='ghost'
            size='icon-sm'
            aria-label='收起已结束'
            aria-expanded
            disabled={adding}
            onClick={onCollapse}
            className='size-7 text-muted-foreground [@media(pointer:coarse)]:size-11'
          >
            <ChevronDown />
          </Button>
        )}
      </div>
    </div>
  )
}
