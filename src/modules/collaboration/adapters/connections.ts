import {
  connectDocumentSession as activate,
  type DocumentSessionOptions,
} from '@/modules/collaboration/adapters/session/activation'
import { createSessionCallbacks } from '@/modules/collaboration/adapters/session/callbacks'

export {
  joinCollaborationCommentSession,
  leaveCollaborationCommentSession,
  registerCollaborationCommentSession,
  renewCollaborationCommentSession,
} from '@/modules/collaboration/adapters/session/service'

export { startCollaborationLeaseMonitor } from '@/modules/collaboration/adapters/session/lease'

export function connectDocumentSession(options: DocumentSessionOptions) {
  return activate(options, createSessionCallbacks)
}

export {
  clearStoredSession,
  getStoredSessionRole,
  rememberSessionRole,
} from '@/modules/collaboration/adapters/session/storage'

export { createCollaborationSessionId } from '@/modules/collaboration/adapters/shared/session'

export { openCollaborationChannel } from '@/modules/collaboration/adapters/realtime-channel'

export { createRealtimeUserId } from '@/modules/collaboration/adapters/shared/realtime-user'

export { useRealtimeCursors } from '@/modules/collaboration/adapters/cursor/hook'
