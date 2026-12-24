import { createObservers } from '@/lib/data/observers'

export const analysisChanges =
  createObservers<[owner: string, change: 'summary' | 'findings']>()
