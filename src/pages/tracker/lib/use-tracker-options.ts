import {
  clearOptionPages,
  resumeOptionPages,
  versionOptionPages,
} from '@/modules/resume/flows/options/pages'
import { useOptionPage } from '@/modules/resume/flows/options/use-option-page'
import {
  listShareResumeOptions,
  listShareVersionOptions,
  listRecentResumeOptions,
} from '@/modules/resume/adapters/supabase/catalog/share'
import {
  getTrackerAccountScope,
  onTrackerVisitEnd,
} from '@/modules/tracker/store/account-scope'

export interface TrackerOption {
  value: string
  label: string
}

onTrackerVisitEnd(clearOptionPages)

function readResumes(_target: string, keyword: string, offset: number) {
  if (keyword) return listShareResumeOptions(keyword, offset)

  const { userId } = getTrackerAccountScope()

  if (!userId) throw new Error('登录状态已改变')

  return listRecentResumeOptions(userId, offset)
}

export function useTrackerOptions(open: boolean, resumeId?: string) {
  const resumes = useOptionPage(
    resumeOptionPages,
    '',
    open && resumeId === undefined,
    readResumes,
    'recent',
  )

  const versions = useOptionPage(
    versionOptionPages,
    resumeId ?? '',
    open && Boolean(resumeId),
    listShareVersionOptions,
  )

  if (resumeId === undefined)
    return {
      ...resumes,
      items: resumes.items.map((row) => ({
        value: row.resume_id,
        label: row.display_name,
      })),
    }

  return {
    ...versions,
    items: versions.items.map((row) => ({
      value: String(row.id),
      label: row.version_name
        ? 'V' + row.version_no + ' · ' + row.version_name
        : 'V' + row.version_no,
    })),
  }
}
