import type { SubmissionTarget } from '@/modules/tracker/contracts/submissions'

export type SubmissionFormProps = SubmissionTarget & {
  opener?: HTMLElement | null
  fallbackFocus?: () => HTMLElement | null
  onClose: () => void
}
