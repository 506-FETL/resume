import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { useRef } from 'react'
import { toast } from 'sonner'
import {
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'
import type { useJobDrawer } from '../use-job-drawer'
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  MoreHorizontal,
  Pencil,
  SquareCheckBig,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { APPLICATION_STATUS_ORDER } from '../../../const'
import { boardSubmissionWarning } from '../../../utils/workflow'
import { reportWorkflowDialogFailure } from '../../../store/conflict'
import useTrackerStore from '../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

type Props = {
  selectedJob: JobApplication
  includeEdit: boolean
  board: boolean
} & Pick<
  ReturnType<typeof useJobDrawer>,
  'startEditing' | 'handleStepBack' | 'openConfirmation' | 'handleArchive'
>

export function DrawerActionMenu({
  selectedJob,
  includeEdit,
  board,
  startEditing,
  handleStepBack,
  openConfirmation,
  handleArchive,
}: Props) {
  const reduce = useReducedMotion()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const afterCloseRef = useRef<(() => void) | null>(null)

  const index = APPLICATION_STATUS_ORDER.indexOf(selectedJob.status)
  const previous = index > 0 ? APPLICATION_STATUS_ORDER[index - 1] : null

  const warnOnBack =
    board && previous && boardSubmissionWarning(selectedJob, previous)

  const toggleFocus = () => {
    const scope = getTrackerAccountScope()

    useTrackerStore
      .getState()
      .toggleJobFocus(
        selectedJob.id,
        !selectedJob.focused_at,
        selectedJob.focused_at,
      )
      .catch((error) => {
        if (isTrackerAccountScopeCurrent(scope))
          toast.error('关注标记保存失败', {
            description: getTrackerErrorMessage(error),
          })
      })
  }

  const selectJob = () => {
    const store = useTrackerStore.getState()

    store.closeJobDrawer()
    store.selectBoardJobs([selectedJob.id], true)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          data-tracker-edit={includeEdit || board ? 'main' : undefined}
          ref={triggerRef}
          variant={includeEdit ? 'outline' : 'ghost'}
          size={includeEdit ? 'icon' : 'icon-sm'}
          className={
            includeEdit
              ? 'size-11'
              : 'w-[30px] [@media(pointer:coarse)]:size-11'
          }
          aria-label='更多操作'
        >
          <MoreHorizontal className='size-4' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='end'
        className={warnOnBack ? 'w-60' : 'w-48'}
        style={{ animationDuration: `${reduce ? 0 : DURATION.fast}s` }}
        onCloseAutoFocus={(event) => {
          const action = afterCloseRef.current

          if (!action) return

          event.preventDefault()
          afterCloseRef.current = null
          triggerRef.current?.focus({ preventScroll: true })
          action()
        }}
      >
        {board && (
          <>
            <DropdownMenuItem onSelect={toggleFocus}>
              <Star aria-hidden />
              {selectedJob.focused_at ? '取消关注' : '关注职位'}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                afterCloseRef.current = selectJob
              }}
            >
              <SquareCheckBig aria-hidden />
              选择此职位
            </DropdownMenuItem>
          </>
        )}
        {selectedJob.status === 'rejected' && (
          <DropdownMenuItem
            onSelect={() => {
              afterCloseRef.current = () =>
                useTrackerStore
                  .getState()
                  .requestReopen(selectedJob.id)
                  .catch(reportWorkflowDialogFailure)
            }}
          >
            <ArrowRight className='size-4' />
            恢复流程
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onSelect={() => {
            afterCloseRef.current = () =>
              useTrackerStore.getState().openAddDrawer(selectedJob)
          }}
        >
          <BriefcaseBusiness className='size-4' />
          转到同公司其他岗位
        </DropdownMenuItem>
        {(includeEdit || board) && (
          <DropdownMenuItem
            onSelect={() => {
              afterCloseRef.current = () => startEditing()
            }}
          >
            <Pencil className='size-4' />
            编辑信息
          </DropdownMenuItem>
        )}
        {(includeEdit || board) && <DropdownMenuSeparator />}
        <DropdownMenuItem
          disabled={!previous}
          onSelect={() => {
            afterCloseRef.current = handleStepBack
          }}
        >
          <ArrowLeft className='size-4' />
          <span>
            回退到上一阶段
            {warnOnBack && (
              <span className='mt-0.5 block text-xs text-muted-foreground'>
                {warnOnBack}
              </span>
            )}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={selectedJob.status === 'rejected'}
          onSelect={() => {
            afterCloseRef.current = () => openConfirmation('reject')
          }}
          className='text-destructive focus:text-destructive'
        >
          <XCircle className='size-4' />
          结束该流程
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            afterCloseRef.current = handleArchive
          }}
        >
          <Archive className='size-4' />
          {selectedJob.archived ? '取消归档' : '归档'}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            afterCloseRef.current = () => openConfirmation('delete')
          }}
          className='text-destructive focus:text-destructive'
        >
          <Trash2 className='size-4' />
          删除该记录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
