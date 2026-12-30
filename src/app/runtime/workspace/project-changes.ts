import { record } from '@/lib/diagnostics'
import { resumeChanges } from '@/modules/resume/application/changes'
import { accountIdentity } from '@/modules/identity/store/account'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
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
import { notifyWorkspaceChanges } from '@/modules/workspace/adapters/changes'

// 从其他页面退出或换账号时，首页可能还没有加载。
function projectAccount({
  userId,
  authStatus,
}: ReturnType<typeof accountIdentity.getState>) {
  if (userId) readRecentCards(userId)
  else if (authStatus === 'anonymous') clearRecentCards()
}

export function projectWorkspaceChanges() {
  const failed = () => record('projection', 'failed')

  projectAccount(accountIdentity.getState())

  const stop = [
    accountIdentity.subscribe((current, previous) => {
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
    resumeChanges.subscribe(notifyWorkspaceChanges),
    jobChanges.subscribe(notifyWorkspaceChanges),
    analysisChanges.subscribe(notifyWorkspaceChanges),
  ]

  return () => stop.forEach((dispose) => dispose())
}
