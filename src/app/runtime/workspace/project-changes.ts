import { record } from '@/lib/diagnostics'
import { resumeChanges } from '@/modules/resume/application/changes'
import { accountIdentity } from '@/modules/identity/store/account'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { changeCreationAccount } from '@/modules/resume/adapters/automerge/initialization'
import {
  clearRecentCards,
  readRecentCards,
} from '@/modules/resume/library/application/recent-cards'
import {
  onResumeReadFailure,
  subscribeResumeReadChanges,
} from '@/modules/resume/application/read-events'
import { jobChanges } from '@/modules/tracker/application/changes'
import { analysisChanges } from '@/modules/optimization/application/changes'
import {
  notifyWorkspaceChanges,
  sections,
} from '@/modules/workspace/adapters/changes'

// 从其他页面退出或换账号时，首页可能还没有加载。
function projectAccount({
  userId,
  authStatus,
}: ReturnType<typeof accountIdentity.getState>) {
  changeCreationAccount(userId ?? undefined)

  if (userId) readRecentCards(userId)
  else if (authStatus === 'anonymous') clearRecentCards()
}

export function projectWorkspaceChanges() {
  const failed = () => record('projection', 'failed')

  projectAccount(accountIdentity.getState())

  const stop = [
    accountIdentity.subscribe((current, previous) => {
      const departed = previous.userId

      if (departed && departed !== current.userId)
        import('@/modules/review/application/comment-cache-service')
          .then(({ clearAccountComments }) => clearAccountComments(departed))
          .catch(failed)

      if (
        current.userId !== previous.userId ||
        current.authStatus !== previous.authStatus
      )
        projectAccount(current)
    }),
    subscribeResumeReadChanges((id) => {
      if (!isOfflineResumeId(id)) clearRecentCards()
    }),
    onResumeReadFailure(failed),
    resumeChanges.onFailure(failed),
    jobChanges.onFailure(failed),
    analysisChanges.onFailure(failed),
    resumeChanges.subscribe((owner, change) => {
      if (change === 'deleted') notifyWorkspaceChanges(owner, ...sections)
      else if (change === 'renamed') notifyWorkspaceChanges(owner, 'versions')
      else notifyWorkspaceChanges(owner, 'versions', 'weeklyEdits')
    }),
    jobChanges.subscribe((owner) => notifyWorkspaceChanges(owner, 'jobs')),
    analysisChanges.subscribe((owner, change) => {
      if (change === 'summary') notifyWorkspaceChanges(owner, 'ats', 'trend')
      else notifyWorkspaceChanges(owner, 'ats')
    }),
  ]

  return () => stop.forEach((dispose) => dispose())
}
