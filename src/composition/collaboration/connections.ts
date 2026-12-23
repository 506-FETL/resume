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
