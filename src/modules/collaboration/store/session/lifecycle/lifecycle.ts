import { toast } from 'sonner'
import {
  createCollaborationPhaseState,
  createStoppedSessionState,
} from '@/modules/collaboration/domain/session'
import type {
  CollaborationSessionSetState,
  CollaborationSessionStore,
} from '@/modules/collaboration/contracts/session'
import { stopRichTextSession } from '../rich-text'
import type { CleanupSessionOptions, SessionRuntime } from '../types'

export const setPhase = (
  set: CollaborationSessionSetState,
  phase: Parameters<typeof createCollaborationPhaseState>[0],
  overrides: Parameters<typeof createCollaborationPhaseState>[1] = {},
) => {
  set(createCollaborationPhaseState(phase, overrides))
}

export const cleanupSession = (
  runtime: SessionRuntime,
  set: CollaborationSessionSetState,
  get: () => CollaborationSessionStore,
  { generation, remote, error }: CleanupSessionOptions,
) => {
  if (generation !== runtime.generation) {
    return false
  }

  const state = get()

  runtime.generation += 1
  runtime.stopLeaseMonitor?.()
  runtime.stopLeaseMonitor = null

  const docManager = runtime.readDocument().docManager

  if (
    docManager &&
    (!state.sessionId ||
      docManager.getCollaborationSessionId() === state.sessionId)
  ) {
    try {
      docManager.disableCollaboration()
    } catch (cleanupError) {
      console.warn('[collaboration] Automerge cleanup failed:', cleanupError)
    }
  }

  stopRichTextSession(runtime)

  set(
    createStoppedSessionState({
      phase: remote ? 'ended' : error ? 'error' : 'idle',
      error: error ?? null,
      shareEndedByRemote: remote,
    }),
  )

  if (remote) {
    toast.warning('协作连接已结束')
  }

  return true
}
