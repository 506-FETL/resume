import { toast } from 'sonner'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import {
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
  isTrackerAccountScopeError,
} from '@/store/tracker/account-scope'
import {
  boardPlacement,
  compareBoardJobs,
  projectBoardJob,
} from '@/modules/tracker/domain/process/board-order'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import useTrackerStore from '@/store/tracker/state'
import { SubmissionRefreshError } from '@/modules/tracker/application/workflow/errors'
import { getTrackerConflictAction } from './conflict'

// 看板详情和批量操作没有指针落点，与卡片菜单一样放到可见列首。
export function changeStatusInView(
  id: string,
  target: ApplicationStatus,
  isMobile: boolean,
  expectedRevision?: number,
) {
  const { viewMode, changeJobStatus, jobs, boardMoves, viewJobIds } =
    useTrackerStore.getState()

  if (isMobile || viewMode !== 'board' || target !== 'applied')
    return changeJobStatus(id, target, {}, expectedRevision)

  const job = jobs.find((row) => row.id === id)

  if (!job || job.has_submission)
    return changeJobStatus(id, target, {}, expectedRevision)

  const visible = projectBoardJob(job, boardMoves)
  let first

  for (const row of jobs) {
    if (!viewJobIds.has(row.id) || row.id === id) continue

    const card = projectBoardJob(row, boardMoves)

    if (card.status === target && (!first || compareBoardJobs(card, first) < 0))
      first = card
  }

  const placement = boardPlacement(visible, first ? [first] : [], 0)

  if (expectedRevision !== undefined)
    placement.expectedWorkflowRevision = expectedRevision

  return changeJobStatus(id, target, {}, placement)
}

export function showStatusChangeError(error: unknown, title = '更新状态失败') {
  if (isTrackerAccountScopeError(error)) return
  if (!(error instanceof SubmissionRefreshError)) {
    toast.error(title, {
      description: getTrackerErrorMessage(error),
      action: getTrackerConflictAction(error),
    })

    return
  }

  const scope = getTrackerAccountScope()
  const jobId = error.submission.job_id

  toast.error('投递已保存，职位进度读取失败', {
    action: {
      label: '重新读取',
      onClick: async () => {
        if (!isTrackerAccountScopeCurrent(scope)) return

        try {
          await useTrackerStore.getState().refreshSubmissionJob(jobId)
        } catch (cause) {
          if (isTrackerAccountScopeCurrent(scope))
            toast.error(getTrackerErrorMessage(cause))
        }
      },
    },
  })
}
