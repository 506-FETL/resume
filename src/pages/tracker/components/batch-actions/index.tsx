import { useBatchWrites } from './use-batch-writes'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { ChevronDown, Ellipsis, Trash2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useRef, useState } from 'react'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { Spinner } from '@/components/ui/spinner'
import { Checkbox } from '@/components/ui/checkbox'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { DURATION, EASE } from '@/lib/motion'
import {
  APPLICATION_STATUS_CONFIG,
  APPLICATION_STATUS_ORDER,
} from '../../const'
import {
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'
import useTrackerStore from '../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

export default function BatchActions({
  selectableCount,
}: {
  selectableCount: number | null
}) {
  const { isSelectMode, selectedIds, selectAll, exitSelectMode } =
    useTrackerStore(
      useShallow((state) => ({
        isSelectMode: state.isSelectMode,
        selectedIds: state.selectedIds,
        selectAll: state.selectAll,
        exitSelectMode: state.exitSelectMode,
      })),
    )

  const archived = useTrackerStore((state) => state.showArchived)
  const board = useTrackerStore((state) => state.viewMode === 'board')
  const mobile = useIsMobile()
  const reduce = useReducedMotion()
  const statusTriggerRef = useRef<HTMLButtonElement>(null)
  const deleteTriggerRef = useRef<HTMLButtonElement>(null)

  const [pendingBatchStatus, setPendingBatchStatus] =
    useState<ApplicationStatus | null>(null)

  const [batchStatusOpen, setBatchStatusOpen] = useState(false)
  const [pendingBatchDelete, setPendingBatchDelete] = useState(false)

  const [selectingAll, setSelectingAll] = useState(false)
  const selectedCount = selectedIds.size
  const all = selectedCount > 0 && selectedCount === selectableCount
  const showSelecting = useDelayedBusy(selectingAll)

  const handleSelectAll = async () => {
    const scope = getTrackerAccountScope()

    setSelectingAll(true)

    try {
      await selectAll()
    } catch (error) {
      if (isTrackerAccountScopeCurrent(scope))
        toast.error(getTrackerErrorMessage(error))
    } finally {
      setSelectingAll(false)
    }
  }

  const handleExitSelectMode = () => {
    exitSelectMode()

    requestAnimationFrame(() => {
      document
        .getElementById('tracker-batch-toggle')
        ?.focus({ preventScroll: true })
    })
  }

  const { apply, busy, captureBatch } = useBatchWrites(handleExitSelectMode)

  const [pendingSelection, setPendingSelection] =
    useState<ReturnType<typeof captureBatch>>()

  const confirmationCount = pendingSelection?.selectedIds.size ?? 0
  const showBusy = useDelayedBusy(busy)
  const disabled = busy || selectingAll || !selectedCount

  // 批量改到终态「已结束」需二次确认，与看板拖拽/抽屉单条路径一致
  const handleBatchStatusChange = (newStatus: ApplicationStatus) => {
    if (newStatus === 'rejected' || newStatus === 'offer') {
      setPendingBatchStatus(newStatus)
      setPendingSelection(captureBatch())
      setBatchStatusOpen(true)

      return
    }

    apply(newStatus)
  }

  return (
    <>
      <AnimatePresence initial={false}>
        {isSelectMode && (
          <PresenceDiv
            key='batch-actions'
            initial={
              reduce ? false : { opacity: 0, transform: 'translateY(3px)' }
            }
            animate={{ opacity: 1, transform: 'translateY(0px)' }}
            transition={{
              duration: reduce ? 0 : DURATION.fast,
              ease: EASE.out,
            }}
            className='flex min-w-0 flex-1 flex-wrap items-center justify-between gap-0.5 text-sm @min-[780px]/tracker:gap-2'
          >
            <label
              aria-live='polite'
              aria-busy={busy || selectingAll}
              className='flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-500/[0.08] px-2 text-[13px] font-medium whitespace-nowrap text-indigo-600 tabular-nums @min-[780px]/tracker:gap-2 @min-[780px]/tracker:px-3 @min-[780px]/tracker:text-sm dark:text-indigo-300'
            >
              <Checkbox
                id='tracker-select-all'
                checked={all || (selectedCount ? 'indeterminate' : false)}
                disabled={busy || selectingAll || selectableCount === 0}
                aria-label={all ? '取消全选' : '全选所有页的职位'}
                onCheckedChange={handleSelectAll}
                className='cursor-pointer border-indigo-400 data-[state=checked]:border-indigo-600 data-[state=checked]:bg-indigo-600 data-[state=checked]:text-white data-[state=indeterminate]:border-indigo-600 data-[state=indeterminate]:bg-indigo-600 data-[state=indeterminate]:text-white'
              />
              {(showSelecting || showBusy) && (
                <Spinner aria-hidden className='size-3.5' />
              )}
              已选 {selectedCount} / {selectableCount ?? '—'}
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={statusTriggerRef}
                  disabled={disabled}
                  variant='ghost'
                  size='sm'
                  className='gap-0.5 px-1 @min-[780px]/tracker:px-2'
                  aria-label='改阶段'
                >
                  改阶段
                  <ChevronDown className='size-3.5' />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-48 rounded-xl'>
                {[
                  ...APPLICATION_STATUS_ORDER,
                  'rejected' as ApplicationStatus,
                ].map((status) => (
                  <DropdownMenuItem
                    key={status}
                    onSelect={() => handleBatchStatusChange(status)}
                  >
                    <span>标记为{APPLICATION_STATUS_CONFIG[status].label}</span>
                  </DropdownMenuItem>
                ))}
                {board && !mobile && (
                  <p className='border-t px-2 py-2 text-xs leading-5 text-muted-foreground'>
                    首次移到已投递只记录投递，之后不能补传简历原件。
                  </p>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant='ghost'
              size='sm'
              className='px-1 @min-[780px]/tracker:px-2'
              disabled={disabled}
              onClick={() => apply('archive')}
            >
              {archived ? '取消归档' : '归档'}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={deleteTriggerRef}
                  disabled={disabled}
                  variant='ghost'
                  size='icon-sm'
                  aria-label='更多批量操作'
                >
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' className='w-36 rounded-xl'>
                <DropdownMenuItem
                  variant='destructive'
                  onSelect={() => {
                    setPendingSelection(captureBatch())
                    setPendingBatchDelete(true)
                  }}
                >
                  <Trash2 />
                  删除选中
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span
              className='hidden h-3.5 w-px bg-border @min-[360px]/tracker:block'
              aria-hidden
            />
            <Button
              variant='ghost'
              size='sm'
              disabled={busy}
              id='tracker-batch-exit'
              aria-label='退出批量管理'
              className='px-1 text-indigo-600 @min-[780px]/tracker:px-2 dark:text-indigo-300'
              onClick={handleExitSelectMode}
            >
              取消
            </Button>
          </PresenceDiv>
        )}
      </AnimatePresence>
      <AlertDialog open={batchStatusOpen} onOpenChange={setBatchStatusOpen}>
        <AlertDialogContent
          className='max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto'
          onCloseAutoFocus={(event) => {
            const target = useTrackerStore.getState().isSelectMode
              ? statusTriggerRef.current
              : document.getElementById('tracker-batch-toggle')

            if (target?.isConnected) {
              event.preventDefault()
              target.focus({ preventScroll: true })
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>确认批量变更流程？</AlertDialogTitle>
            <AlertDialogDescription>
              将把选中的 {confirmationCount} 个职位标记为「
              {pendingBatchStatus
                ? APPLICATION_STATUS_CONFIG[pendingBatchStatus].label
                : ''}
              」。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setBatchStatusOpen(false)}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              className='bg-destructive text-destructive-foreground hover:bg-destructive/90'
              onClick={() => {
                setBatchStatusOpen(false)

                if (pendingBatchStatus && pendingSelection)
                  apply(pendingBatchStatus, pendingSelection)
              }}
            >
              确认
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingBatchDelete}
        onOpenChange={(open) => !open && setPendingBatchDelete(false)}
      >
        <AlertDialogContent
          className='max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto'
          onCloseAutoFocus={(event) => {
            const target = useTrackerStore.getState().isSelectMode
              ? deleteTriggerRef.current
              : document.getElementById('tracker-batch-toggle')

            if (target?.isConnected) {
              event.preventDefault()
              target.focus({ preventScroll: true })
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除选中的职位？</AlertDialogTitle>
            <AlertDialogDescription>
              选中的 {confirmationCount}{' '}
              个职位及其投递记录、原件和历次更正文件将永久删除，无法恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className='max-h-[35dvh] overflow-y-auto text-sm'>
            {pendingSelection?.jobs.map((job) => (
              <li
                key={job.id}
                className='border-b py-2 wrap-anywhere last:border-0'
              >
                {job.company} · {job.position}
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingBatchDelete(false)}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              className='bg-destructive text-destructive-foreground hover:bg-destructive/90'
              onClick={() => {
                setPendingBatchDelete(false)

                if (pendingSelection) apply('delete', pendingSelection)
              }}
            >
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
