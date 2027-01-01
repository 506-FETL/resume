import { readProjection } from '../../supabase/get-by-id'
import type { ResumeHistoryResumeRecord } from '../../../contracts/history'
import { RESUME_SELECTOR } from './selectors'

export async function getResumeHistoryResume(resumeId: string) {
  return readProjection<ResumeHistoryResumeRecord>(resumeId, RESUME_SELECTOR)
}
