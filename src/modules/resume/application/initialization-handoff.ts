import type { PersistedResumeSnapshot } from '../contracts/schema/persisted'

interface CreatedResumeInitialization {
  ownerId: string
  resumeId: string
  updatedAt: string
  snapshot: Partial<PersistedResumeSnapshot>
}

export function createInitializationHandoff() {
  let activeOwner: string | undefined

  let current:
    | {
        ownerId: string
        resumeId: string
        receipt?: CreatedResumeInitialization
      }
    | undefined

  function changeCreationAccount(owner: string | undefined) {
    if (activeOwner === owner) return

    activeOwner = owner
    current = undefined
  }

  function beginResumeInitialization(ownerId: string | null, resumeId: string) {
    if (!ownerId || ownerId !== activeOwner) return

    const target = { ownerId, resumeId }

    current = target

    return (receipt: CreatedResumeInitialization) => {
      if (
        current !== target ||
        receipt.ownerId !== ownerId ||
        receipt.resumeId !== resumeId
      )
        return

      current = { ...target, receipt }
    }
  }

  function takeCreatedResumeInitialization(resumeId: string, ownerId: string) {
    if (current?.ownerId !== ownerId || current.resumeId !== resumeId) return

    const receipt = current.receipt

    // 目标已经打开，迟到的响应不能在下次打开时当成首开数据。
    current = undefined

    return receipt
  }

  return {
    changeCreationAccount,
    beginResumeInitialization,
    takeCreatedResumeInitialization,
  }
}
