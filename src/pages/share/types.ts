import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'

export type Share = ResumeShareRecord

export interface ShareSelection {
  currentId: string
  choose: (id: string) => void
}
