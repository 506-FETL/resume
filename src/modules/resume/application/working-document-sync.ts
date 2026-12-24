import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'

export type WorkingDocumentSyncListener = (
  snapshot: PersistedResumeSnapshot,
) => Promise<void>

interface WorkingDocumentSyncState {
  listener: WorkingDocumentSyncListener
  current: Promise<void>
  lastError: Error | null
}

const states = new Map<string, WorkingDocumentSyncState>()

export function subscribeToWorkingDocument(
  resumeId: string,
  listener: WorkingDocumentSyncListener,
) {
  const state: WorkingDocumentSyncState = {
    listener,
    current: Promise.resolve(),
    lastError: null,
  }

  states.set(resumeId, state)

  return () => {
    if (states.get(resumeId) === state) states.delete(resumeId)
  }
}

/** 保存已成功，订阅者失败不能改变保存结果。 */
export async function notifyWorkingDocumentPersisted(
  resumeId: string,
  snapshot: PersistedResumeSnapshot,
) {
  const state = states.get(resumeId)

  if (!state) return

  state.current = state.current
    .catch(() => undefined)
    .then(() => state.listener(snapshot))
    .then(() => {
      state.lastError = null
    })
    .catch((error: unknown) => {
      state.lastError =
        error instanceof Error ? error : new Error('工作稿同步失败')
    })

  await state.current
}

export async function waitForWorkingDocumentSync(resumeId: string) {
  const state = states.get(resumeId)

  if (!state) return false

  await state.current

  if (state.lastError) throw state.lastError

  return true
}
