import { record } from '@/lib/diagnostics'
import { resumeChanges } from '@/modules/resume/application/changes'
import { onResumeReadFailure } from '@/modules/resume/application/read-events'
import { jobChanges } from '@/modules/tracker/application/changes'
import { analysisChanges } from '@/modules/optimization/application/changes'
import {
  notifyWorkspaceChanges,
  sections,
} from '@/modules/workspace/adapters/changes'

export function projectWorkspaceChanges() {
  const failed = () => record('projection', 'failed')

  const stop = [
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
