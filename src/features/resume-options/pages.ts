import { createOptionPages } from '@/lib/data/option-pages'
import useUserStore from '@/store/user'
import { subscribeResumeReadChanges } from '@/lib/resume-read-events'
import type { ResumeHistoryShareOption } from '@/lib/supabase/resume/history/queries/resumes'
import type { ShareResumeOption } from '@/lib/supabase/resume/share/option-pages'

export const resumeOptionPages = createOptionPages<ShareResumeOption>()

export const versionOptionPages = createOptionPages<ResumeHistoryShareOption>()

export function invalidateVersionPages(resumeId: string) {
  versionOptionPages.clear(resumeId)
}

export function clearOptionPages() {
  resumeOptionPages.clear()
  versionOptionPages.clear()
}

useUserStore.subscribe((current, previous) => {
  if (current.accountRevision !== previous.accountRevision) clearOptionPages()
})

subscribeResumeReadChanges((id) => {
  resumeOptionPages.clear()
  versionOptionPages.clear(id)
})
