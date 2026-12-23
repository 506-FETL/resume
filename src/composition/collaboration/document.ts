import { CollaborationSessionManager } from '@/modules/collaboration/adapters/automerge/session-manager'
import type { SessionDocumentPort } from '@/modules/collaboration/contracts/document'
import type { CollaborationCallbacks } from '@/modules/resume/contracts/collaboration'

interface Manager extends Omit<
  SessionDocumentPort,
  'isInitialized' | 'enableCollaboration'
> {
  getHandle(): unknown
  enableCollaboration(
    sessionId: string,
    callbacks: CollaborationCallbacks,
    session: typeof CollaborationSessionManager,
  ): ReturnType<SessionDocumentPort['enableCollaboration']>
}

// 同一稿的同步前后须比较文档实例，复用端口以保留切稿守卫。
const documents = new WeakMap<Manager, SessionDocumentPort>()

export function documentPort(manager: Manager): SessionDocumentPort {
  const existing = documents.get(manager)

  if (existing) return existing

  const port: SessionDocumentPort = {
    isInitialized: () => Boolean(manager.getHandle()),
    canPersist: () => manager.canPersist(),
    getDocumentUrl: () => manager.getDocumentUrl(),
    getCollaborationSessionId: () => manager.getCollaborationSessionId(),
    enableCollaboration: (id, callbacks) =>
      manager.enableCollaboration(id, callbacks, CollaborationSessionManager),
    disableCollaboration: (activationId) =>
      manager.disableCollaboration(activationId),
    broadcastCollaborationEvent: (event, data) =>
      manager.broadcastCollaborationEvent(event, data),
  }

  documents.set(manager, port)

  return port
}
