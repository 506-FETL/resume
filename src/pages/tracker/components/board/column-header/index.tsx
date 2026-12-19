import type { RefCallback } from 'react'
import type { ApplicationStatus } from '@/features/tracker/types'
import {
  CheckSquare,
  ChevronDown,
  Ellipsis,
  PanelRightClose,
  Plus,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { isTrackerAccountScopeError } from '@/features/tracker/account-scope'
import { useDelayedBusy } from '@/hooks/use-delayed-busy'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { APPLICATION_STATUS_CONFIG } from '../../../const'
import useTrackerStore from '../../../store'
import { getTrackerErrorMessage } from '../../../utils'
import { StageMark } from '../../stage-mark'

interface ColumnHeaderProps {
  status: ApplicationStatus
  count: number | string
  onCollapse: () => void
  collapseRef?: RefCallback<HTMLButtonElement>
}

export function ColumnHeader({
  status,
  count,
  onCollapse,
  collapseRef,
}: ColumnHeaderProps) {
  const archived = useTrackerStore((state) => state.showArchived)
  const [selecting, setSelecting] = useState(false)
  const showBusy = useDelayedBusy(selecting)
  const collapseAfterCloseRef = useRef(false)
  const reduce = useReducedMotion()
  const label = APPLICATION_STATUS_CONFIG[status].label
  const rejected = status === 'rejected'
  const duration = reduce ? '0s' : DURATION.fast + 's'

  async function selectColumn() {
    setSelecting(true)

    try {
      await useTrackerStore.getState().selectColumn(status)
    } catch (error) {
      if (!isTrackerAccountScopeError(error))
        toast.error('选择职位失败', {
          description: getTrackerErrorMessage(error),
        })
    } finally {
      setSelecting(false)
    }
  }

  return (
    <>
      <div className='flex h-11 shrink-0 items-center gap-2 pr-2.5 pl-3.5 text-sm'>
        <StageMark status={status} />
        <h3 className='font-semibold'>{label}</h3>
        <span className='text-[13px] text-muted-foreground tabular-nums'>
          {count}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              ref={rejected ? undefined : collapseRef}
              data-board-column-menu
              variant='ghost'
              size='icon-sm'
              aria-label={label + '列操作'}
              aria-busy={selecting}
              className='ml-auto text-muted-foreground hover:bg-background [@media(pointer:coarse)]:size-11'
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
              disabled={count === 0 || selecting}
              onSelect={selectColumn}
            >
              <CheckSquare />
              选择本列职位
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                collapseAfterCloseRef.current = true
              }}
            >
              <PanelRightClose />
              收起此列
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {rejected && (
          <Button
            ref={collapseRef}
            variant='ghost'
            size='icon-sm'
            aria-label='收起已结束'
            aria-expanded
            onClick={onCollapse}
            className='-ml-2 text-muted-foreground hover:bg-background [@media(pointer:coarse)]:size-11'
          >
            <ChevronDown />
          </Button>
        )}
      </div>
      {!archived && (
        <Button
          type='button'
          variant='outline'
          size='sm'
          aria-label={'在' + label + '新增职位'}
          className='mx-2.5 mb-2.5 h-8 rounded-lg border-foreground/[0.09] bg-card/75 text-muted-foreground shadow-none hover:bg-card hover:text-foreground [@media(pointer:coarse)]:h-11'
          style={{ transitionDuration: duration }}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            useTrackerStore.getState().openAddDrawer(undefined, status)
          }}
        >
          <Plus aria-hidden />
        </Button>
      )}
    </>
  )
}
