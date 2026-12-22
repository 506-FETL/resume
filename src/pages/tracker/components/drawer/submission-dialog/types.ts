import type { JobSubmission } from '@/lib/tracker/submission-types'

export interface SubmissionFormProps {
  opener?: HTMLElement | null
  jobId: string
  requestId: string
  correctingRecord?: JobSubmission
  onClose: () => void
}
