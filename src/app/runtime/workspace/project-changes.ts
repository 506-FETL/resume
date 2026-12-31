import { record } from '@/lib/diagnostics'
import { resumeChanges } from '@/modules/resume/application/changes'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { clearRecentCards } from '@/modules/resume/library/application/recent-cards'
import {
  onResumeReadFailure,
  subscribeResumeReadChanges,
} from '@/modules/resume/application/read-events'
import { jobChanges } from '@/modules/tracker/application/changes'
import { analysisChanges } from '@/modules/optimization/application/changes'
import { notifyWorkspaceChanges } from '@/modules/workspace/adapters/changes'

export function projectWorkspaceChanges() {
  const failed = () => record('projection', 'failed')

  async function invalidateJobs(owner: string) {
    const { workspaceQueryClient } = await import('@/lib/data/query-client')

    for (const key of ['job-context', 'tracker-pages', 'tracker-board-head']) {
      workspaceQueryClient.invalidateQueries({
        queryKey: [key, owner],
        refetchType: 'none',
      })
    }
  }

  const stop = [
    subscribeResumeReadChanges((id) => {
      if (!isOfflineResumeId(id)) clearRecentCards()
    }),
    onResumeReadFailure(failed),
    resumeChanges.onFailure(failed),
    jobChanges.onFailure(failed),
    analysisChanges.onFailure(failed),
    resumeChanges.subscribe(notifyWorkspaceChanges),
    resumeChanges.subscribe((owner, change) => {
      if (change === 'deleted') return invalidateJobs(owner)
    }),
    jobChanges.subscribe(notifyWorkspaceChanges),
    jobChanges.subscribe(invalidateJobs),
    analysisChanges.subscribe(notifyWorkspaceChanges),
  ]

  return () => stop.forEach((dispose) => dispose())
}
