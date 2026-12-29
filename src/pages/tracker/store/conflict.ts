import { toast } from 'sonner'
import { isTrackerAccountScopeError } from '@/modules/tracker/store/account-scope'
import {
  TrackerProcessError,
  getTrackerErrorMessage,
} from '@/modules/tracker/contracts/errors'
import { openTrackerTarget } from './open-target'

export function reportWorkflowDialogFailure(error: unknown) {
  if (!isTrackerAccountScopeError(error))
    toast.error('暂时无法继续操作', {
      description: getTrackerErrorMessage(error),
    })
}

export function getTrackerConflictAction(
  error: unknown,
  beforeOpen?: () => void,
) {
  const conflict =
    error instanceof TrackerProcessError ? error.conflictJobId : null

  if (!conflict) return undefined

  return {
    label: '打开冲突岗位',
    onClick: () => {
      beforeOpen?.()
      openTrackerTarget(conflict)
    },
  }
}
