import useUserStore from '@/modules/identity/store'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { refreshQueries, workspaceQueryClient } from '@/lib/data/query-client'

export const resumeOptionPages = 'resumes'

export const versionOptionPages = 'versions'

export type OptionKind = typeof resumeOptionPages | typeof versionOptionPages

export function clearOptionPages() {
  workspaceQueryClient.removeQueries({ queryKey: ['resume-options'] })
}

export function invalidateVersionPages(resumeId?: string) {
  refreshQueries({
    queryKey: [
      'resume-options',
      versionOptionPages,
      ...(resumeId ? [resumeId] : []),
    ],
  })
}

useUserStore.subscribe((current, previous) => {
  if (current.accountRevision !== previous.accountRevision) clearOptionPages()
})

subscribeResumeReadChanges((id) => {
  refreshQueries({ queryKey: ['resume-options', resumeOptionPages] })
  invalidateVersionPages(id)
})
