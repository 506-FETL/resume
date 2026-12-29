import { SubmissionSaveError } from '@/modules/tracker/contracts/errors'

export function rejectedSubmission(message: string) {
  return new SubmissionSaveError(message, 'rejected')
}
