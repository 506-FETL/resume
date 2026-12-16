import type { ResumeShareRecord } from '@/lib/supabase/resume/share.types'

export type Share = ResumeShareRecord

export interface ShareSelection {
  currentId: string
  choose: (id: string) => void
}
