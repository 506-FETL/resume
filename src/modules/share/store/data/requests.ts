import { accountIdentity } from '@/modules/identity/store/account'
import type { PublicationScope } from '@/modules/share/contracts/publication'
import type { ResumeShareRecord } from '@/modules/share/contracts/share.types'
import { createCreationJournal } from '@/modules/share/application/creation-recovery'

type DialogChanges = Map<string, ResumeShareRecord | null>

export function createShareRequests() {
  let pending: { resumeId: string; changes: DialogChanges } | undefined
  const creating = new Set<string>()
  let journal = createCreationJournal()

  return {
    beginDialogRead(resumeId: string) {
      const changes: DialogChanges = new Map()

      pending = { resumeId, changes }

      return changes
    },
    finishDialogRead(changes: DialogChanges) {
      if (pending?.changes === changes) pending = undefined
    },
    creating,
    get journal() {
      return journal
    },
    get generation() {
      return accountIdentity.getState().accountRevision
    },
    capture(currentOwner: () => string | undefined): PublicationScope {
      const ownerId = currentOwner()

      if (!ownerId) throw new Error('用户未登录')

      const submitted = this.generation
      const scope = journal

      return {
        ownerId,
        generation: submitted,
        assertCurrent: (id = ownerId) => {
          if (
            this.generation !== submitted ||
            scope !== journal ||
            currentOwner() !== ownerId ||
            id !== ownerId
          )
            throw new Error('登录状态已变更，请重新加载')
        },
      }
    },
    remember(record: ResumeShareRecord, removed = false) {
      if (pending?.resumeId === record.resume_id)
        pending.changes.set(record.id, removed ? null : record)
    },
    clear() {
      pending = undefined
      creating.clear()
      journal = createCreationJournal()
    },
  }
}

export type ShareRequests = ReturnType<typeof createShareRequests>
