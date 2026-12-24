import { createObservers } from '@/lib/data/observers'

export const jobChanges = createObservers<[owner: string]>()
