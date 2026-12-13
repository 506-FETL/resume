import type { JobSubmission } from '@/features/tracker/submission-types'

export interface SubmissionFormProps {
  opener?: HTMLElement | null
  jobId: string
  requestId: string
  correctingRecord?: JobSubmission
  onClose: () => void
}
