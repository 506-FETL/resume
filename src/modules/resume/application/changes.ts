import { createObservers } from '@/lib/data/observers'

type ResumeChange = 'version' | 'created' | 'renamed' | 'deleted'

export const resumeChanges =
  createObservers<[owner: string, change: ResumeChange]>()
