import type { JobSubmission } from '@/modules/tracker/contracts/submissions'

export interface SubmissionFormProps {
  opener?: HTMLElement | null
  jobId: string
  requestId: string
  correctingRecord?: JobSubmission
  onClose: () => void
}
