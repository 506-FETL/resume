import { CollaborationOperationError } from '@/modules/collaboration/contracts/errors'
import type {
  CollaborationSessionStore,
  PreparedGuestSession,
} from '@/modules/collaboration/contracts/session'

export function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

export function assertPreparedSession(
  prepared: PreparedGuestSession,
  generation: number,
  get: () => CollaborationSessionStore,
) {
  const state = get()

  if (
    prepared.generation !== generation ||
    state.sessionId !== prepared.sessionId ||
    state.resumeId !== prepared.resumeId ||
    state.role !== 'guest'
  ) {
    throw new CollaborationOperationError('协作会话已切换', {
      code: 'session_changed',
    })
  }
}
