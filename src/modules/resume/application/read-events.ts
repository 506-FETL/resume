import { createObservers } from '@/lib/data/observers'

interface ResumeReadReceipt {
  owner: string
  label: { resume_id: string; display_name: string; updated_at: string }
}

const events =
  createObservers<[resumeId?: string, receipt?: ResumeReadReceipt]>()

export const notifyResumeReadChanged = events.publish

export const subscribeResumeReadChanges = events.subscribe

export const onResumeReadFailure = events.onFailure
