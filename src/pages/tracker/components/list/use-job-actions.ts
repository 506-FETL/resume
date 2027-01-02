import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { JobDeletionTarget } from '@/modules/tracker/contracts/commands'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { isTerminalStatus } from '@/modules/tracker/domain/process/status'
import { TRACKER_SEARCH_INPUT_ID } from '../../const'
import useTrackerStore, { getTrackerConflictAction } from '../../store'

type JobRequest = {
  job: JobDeletionTarget
  action: 'delete' | 'offer' | 'rejected'
  open: boolean
}

export function useJobActions(present = true) {
  const returnFocusRef = useRef<HTMLButtonElement | null>(null)
  const [request, setRequest] = useState<JobRequest | null>(null)
  const changeJobStatus = useTrackerStore((s) => s.changeJobStatus)
  const deleteJobs = useTrackerStore((s) => s.deleteJobs)

  const commitStatus = useCallback(
    async (id: string, status: ApplicationStatus) => {
      try {
        await changeJobStatus(id, status)
      } catch (error) {
        toast.error('更新状态失败', {
          description: getTrackerErrorMessage(error),
          action: getTrackerConflictAction(error),
        })
      }
    },
    [changeJobStatus],
  )

  const changeStatus = useCallback(
    (
      job: JobDeletionTarget,
      status: ApplicationStatus,
      trigger: HTMLButtonElement | null,
    ) => {
      if (!present || job.status === status) return
      if (isTerminalStatus(status)) {
        returnFocusRef.current = trigger
        setRequest({ job, action: status, open: true })

        return
      }

      return commitStatus(job.id, status)
    },
    [commitStatus, present],
  )

  const requestDelete = useCallback(
    (job: JobDeletionTarget, trigger: HTMLButtonElement | null) => {
      if (!present) return

      returnFocusRef.current = trigger
      setRequest({ job, action: 'delete', open: true })
    },
    [present],
  )

  const confirm = async () => {
    if (!present || !request?.open) return

    const { job, action } = request

    if (action !== 'delete') return commitStatus(job.id, action)

    try {
      await deleteJobs([job])
      toast.success('职位已删除')
    } catch (error) {
      toast.error(
        getTrackerErrorMessage(error, '无法确认删除结果，请刷新后核对。'),
      )
    }
  }

  // Radix 退出期间仍会渲染内容，保留本次看到的职位和目标阶段。
  const confirmation = request && {
    ...request,
    open: present && request.open,
    onOpenChange: (open: boolean) => setRequest({ ...request, open }),
    onConfirm: confirm,
    onCloseAutoFocus: (event: Event) => {
      // 菜单项随菜单卸载，回焦到它的入口。
      const trigger = returnFocusRef.current

      const target = trigger?.isConnected
        ? trigger
        : document.getElementById(TRACKER_SEARCH_INPUT_ID)

      returnFocusRef.current = null

      if (!target) return

      event.preventDefault()
      target.focus({ preventScroll: true })
    },
  }

  return { changeStatus, requestDelete, confirmation }
}
