import type { ResumeHistoryVersionListRow } from '@/modules/resume/contracts/history'

export interface ShareResumeOption {
  resume_id: string
  display_name: string
}

export type ResumeHistoryShareOption = Pick<
  ResumeHistoryVersionListRow,
  'id' | 'version_no' | 'version_name' | 'milestone_name' | 'created_at'
>

export const SHARE_OPTION_PAGE_SIZE = 20
