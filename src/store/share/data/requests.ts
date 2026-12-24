import type { PublicationScope } from '@/modules/share/contracts/publication'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import { createCreationJournal } from '@/modules/share/application/creation-recovery'

interface DialogRead {
  result: Promise<ResumeShareRecord[]>
  changes: Map<string, ResumeShareRecord | null>
}

export function createShareRequests() {
  const dialogs = new Map<string, DialogRead>()
  const creating = new Set<string>()
  let generation = 0
  let journal = createCreationJournal()

  return {
    dialogs,
    creating,
    get journal() {
      return journal
    },
    get generation() {
      return generation
    },
    capture(currentOwner: () => string | undefined): PublicationScope {
      const ownerId = currentOwner()

      if (!ownerId) throw new Error('用户未登录')

      const submitted = generation

      return {
        ownerId,
        generation: submitted,
        assertCurrent(id = ownerId) {
          if (
            generation !== submitted ||
            currentOwner() !== ownerId ||
            id !== ownerId
          )
            throw new Error('登录状态已变更，请重新加载')
        },
      }
    },
    remember(record: ResumeShareRecord, removed = false) {
      dialogs
        .get(record.resume_id)
        ?.changes.set(record.id, removed ? null : record)
    },
    clear() {
      generation += 1
      dialogs.clear()
      creating.clear()
      journal = createCreationJournal()
    },
  }
}

export type ShareRequests = ReturnType<typeof createShareRequests>
