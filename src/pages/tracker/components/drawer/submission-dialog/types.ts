import type { SubmissionTarget } from '@/modules/tracker/contracts/submissions'

export type SubmissionFormProps = SubmissionTarget & {
  opener?: HTMLElement | null
  onClose: () => void
}
