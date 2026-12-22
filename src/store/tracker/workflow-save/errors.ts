import { SubmissionSaveError } from '@/modules/tracker/adapters/submissions'

export function rejectedSubmission(message: string) {
  return new SubmissionSaveError(message, 'rejected')
}
