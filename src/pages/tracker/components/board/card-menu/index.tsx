import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  Ellipsis,
  Paperclip,
  Trash2,
} from 'lucide-react'
import { useId, useRef } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { isTrackerAccountScopeError } from '@/store/tracker/account-scope'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { BOARD_COLUMNS } from '../../../const'
import useTrackerStore from '../../../store'
import { reportWorkflowDialogFailure } from '../../../store/conflict'
import { boardSubmissionWarning } from '../../../utils/workflow'
import { cn } from '@/lib/utils'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { StageMark } from '../../stage-mark'
import { useBoardCardActions } from '../card-actions/context'
import { focusColumn } from '../card-actions/focus'

export function CardMenu({ job }: { job: JobApplication }) {
  const triggerRef = useRef<HTMLButtonElement>(null)

  const afterCloseRef = useRef<((button: HTMLButtonElement) => void) | null>(
    null,
  )

  const { move, requestDelete } = useBoardCardActions()
  const warningId = useId()
  const warning = boardSubmissionWarning(job, 'applied')
  const reduce = useReducedMotion()

  const animation = {
    animationDuration: reduce ? '0s' : DURATION.fast + 's',
    animationTimingFunction: 'cubic-bezier(' + EASE.out.join(',') + ')',
  }

  async function toggleArchive() {
    focusColumn(job.status)

    try {
      await useTrackerStore
        .getState()
        .saveJobFields(job.id, { archived: !job.archived }, job)
    } catch (error) {
      if (!isTrackerAccountScopeError(error))
        toast.error(job.archived ? '取消归档失败' : '归档失败', {
          description: getTrackerErrorMessage(error),
        })
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          type='button'
          variant='ghost'
          size='icon-sm'
          className='text-muted-foreground [@media(pointer:coarse)]:size-11'
          aria-label={'更多操作：' + job.company + ' ' + job.position}
          onClick={(event) => event.stopPropagation()}
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        className='w-36'
        data-no-drag
        style={animation}
        onClick={(event) => event.stopPropagation()}
        onCloseAutoFocus={(event) => {
          const action = afterCloseRef.current
          const button = triggerRef.current

          if (!action || !button) return

          event.preventDefault()
          afterCloseRef.current = null
          button.focus({ preventScroll: true })
          action(button)
        }}
      >
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <ArrowRightLeft />
            移动到
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent
              data-no-drag
              className={cn(
                'max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto',
                warning ? 'w-60' : 'w-36',
              )}
              style={animation}
            >
              {BOARD_COLUMNS.map(
                ({ status, label }) =>
                  status !== job.status && (
                    <DropdownMenuItem
                      key={status}
                      aria-label={label}
                      aria-describedby={
                        status === 'applied' && warning ? warningId : undefined
                      }
                      onSelect={() => {
                        afterCloseRef.current = () => {
                          // 直接移动会卸载原按钮，需确认的操作由弹窗接管焦点。
                          if (move(job.id, status)) focusColumn(job.status)
                        }
                      }}
                    >
                      <StageMark status={status} />
                      <span>
                        {label}
                        {status === 'applied' && warning && (
                          <span
                            id={warningId}
                            className='mt-0.5 block text-xs text-muted-foreground'
                          >
                            {warning}
                          </span>
                        )}
                      </span>
                    </DropdownMenuItem>
                  ),
              )}
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        {warning && (
          <DropdownMenuItem
            onSelect={() => {
              afterCloseRef.current = () =>
                useTrackerStore
                  .getState()
                  .requestSubmission(job.id)
                  .catch(reportWorkflowDialogFailure)
            }}
          >
            <Paperclip />
            记录投递
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onSelect={() => {
            afterCloseRef.current = toggleArchive
          }}
        >
          {job.archived ? <ArchiveRestore /> : <Archive />}
          {job.archived ? '取消归档' : '归档'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant='destructive'
          onSelect={() => {
            afterCloseRef.current = (trigger) => requestDelete({ job, trigger })
          }}
        >
          <Trash2 />
          删除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
