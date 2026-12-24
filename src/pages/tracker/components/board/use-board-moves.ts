import { decideJobTransition } from '@/modules/tracker/domain/process/workflow'
import { isTerminalStatus } from '@/modules/tracker/domain/process/status'
import type { RefCallback } from 'react'
import { useCallback, useRef, useState } from 'react'
import type {
  ApplicationStatus,
  JobApplication,
} from '@/modules/tracker/contracts/jobs'
import type { CrossListDropResult } from '@/components/ui/cross-list-drag'
import {
  boardPlacement,
  compareBoardJobs,
  projectBoardJob,
  type BoardPlacement,
} from '@/modules/tracker/domain/process/board-order'
import { toast } from 'sonner'
import useTrackerStore from '../../store'
import { showStatusChangeError } from '../../store/status-change'

export function useBoardMoves(
  columns: Record<ApplicationStatus, JobApplication[]>,
) {
  const pendingMoveJobIdRef = useRef<string | null>(null)

  const [pendingMove, setPendingMove] = useState<{
    jobId: string
    newStatus: ApplicationStatus
    placement: BoardPlacement
  } | null>(null)

  const focusCancel = useCallback<RefCallback<HTMLButtonElement>>((element) => {
    element?.focus({ preventScroll: true })
  }, [])

  function commit(
    jobId: string,
    status: ApplicationStatus,
    placement: BoardPlacement,
  ) {
    const save = useTrackerStore
      .getState()
      .changeJobStatus(jobId, status, {}, placement)
      .catch((error) =>
        showStatusChangeError(
          error,
          placement.source === status ? '保存排序失败' : '更新状态失败',
        ),
      )

    // 恢复流程仍需确认，弹窗打开时先释放拖动预览。
    if (
      placement.source !== status &&
      decideJobTransition({ status: placement.source }, status).kind ===
        'reopen'
    )
      return

    return save
  }

  function move(jobId: string, newStatus: ApplicationStatus, index = 0) {
    const { jobs, boardMoves } = useTrackerStore.getState()
    const original = jobs.find((row) => row.id === jobId)

    if (!original) return

    const job = projectBoardJob(original, boardMoves)

    const manual = useTrackerStore.getState().boardSort === 'manual'

    if (!manual && job.status === newStatus) {
      toast.info('切换到手动排序后，可以拖动调整列内顺序。')

      return
    }

    // 自动排序仅控制展示，写入时仍使用真实看板顺序的相邻卡片。
    const placement = manual
      ? boardPlacement(job, columns[newStatus], index)
      : boardPlacement(job, [...columns[newStatus]].sort(compareBoardJobs), 0)

    if (job.status !== newStatus && isTerminalStatus(newStatus)) {
      pendingMoveJobIdRef.current = jobId
      setPendingMove({ jobId, newStatus, placement })

      return
    }

    return commit(jobId, newStatus, placement)
  }

  function handleDrop({
    itemId,
    sourceId,
    sourceIndex,
    destinationId,
    destinationIndex,
  }: CrossListDropResult) {
    if (sourceId === destinationId && sourceIndex === destinationIndex) return

    return move(itemId, destinationId as ApplicationStatus, destinationIndex)
  }

  return {
    move,
    handleDrop,
    confirmation: {
      pendingMove,
      setPendingMove,
      pendingMoveJobIdRef,
      focusCancel,
      commitMove: () => {
        if (pendingMove)
          commit(
            pendingMove.jobId,
            pendingMove.newStatus,
            pendingMove.placement,
          )
      },
    },
  }
}
