import type { ReadResumeContent } from '../../supabase/get-by-id'
import type { ResumeHistoryResumeRecord } from '../../../contracts/history'
import { RESUME_SELECTOR } from './selectors'

export async function getResumeHistoryResume(
  read: ReadResumeContent,
  resumeId: string,
) {
  return read<ResumeHistoryResumeRecord>(resumeId, RESUME_SELECTOR)
}
