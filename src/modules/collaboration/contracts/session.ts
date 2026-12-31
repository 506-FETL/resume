import type {
  CollaborationCallbacks,
  CollaborationPeer,
} from '@/modules/resume/contracts/collaboration'

export const COLLABORATION_CONNECTION_TIMEOUT_MS = 12_000

export type CollaborationRole = 'host' | 'guest'

export interface CollaborationIdentity {
  userId: string
  userName: string
  color: string
}

export interface CollaborationSelf extends CollaborationIdentity {
  peerId: string | null
}

export interface CollaborationCommentAccess {
  expiresAt: string
  memberLeaseId: string
  scopeId: string
  sessionId: string
  resumeId: string
  versionId: number
  userId: string
  role: 'editor' | 'viewer'
}

export interface CollaborationDocumentBootstrap {
  documentData: string
  updatedAt: string
  documentVersion: number
  heads: string[]
}

export interface CollaborationGuestAuthorization {
  commentAccess: CollaborationCommentAccess
  bootstrap: CollaborationDocumentBootstrap
}

export interface CollaborationParticipantMetadata extends CollaborationIdentity {
  role: CollaborationRole | null
}

export interface CollaborationParticipant {
  peerId: string
  metadata: CollaborationParticipantMetadata
}

export interface StartShareParams {
  resumeId: string
  userId: string
  userName: string
}

export interface JoinShareParams extends StartShareParams {
  sessionId: string
}

export type CollaborationPhase =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'stopping'
  | 'error'

export interface CollaborationSessionState {
  isSharing: boolean
  isConnecting: boolean
  phase: CollaborationPhase
  role: CollaborationRole | null
  sessionId: string | null
  shareUrl: string | null
  resumeId: string | null
  room: import('./ui').CollaborationRoom | null
  participants: Record<string, CollaborationParticipant>
  error: string | null
  self: CollaborationSelf | null
  commentAccess: CollaborationCommentAccess | null
  shareEndedByRemote: boolean
}

export interface CollaborationSessionActions {
  startSharing: (params: StartShareParams) => Promise<void>
  joinSession: (
    params: JoinShareParams,
    hydrate: (snapshot: CollaborationDocumentBootstrap) => Promise<void>,
  ) => Promise<void>
  resumeHosting: (params: JoinShareParams) => Promise<void>
  stopSharing: (options?: {
    silent?: boolean
    bestEffort?: boolean
  }) => Promise<void>
  handleRemoteShareEnd: () => void
  acknowledgeRemoteShareEnd: () => void
}

export type CollaborationSessionStore = CollaborationSessionState &
  CollaborationSessionActions

export type CollaborationSessionSetState = (
  state:
    | Partial<CollaborationSessionState>
    | ((
        state: CollaborationSessionStore,
      ) => Partial<CollaborationSessionState>),
) => void

export interface CollaborationSessionStoreAccess {
  getState: () => CollaborationSessionStore
  setState: CollaborationSessionSetState
}

export interface SessionCallbacksOptions extends CollaborationSessionStoreAccess {
  role: CollaborationRole
  identity: CollaborationIdentity
  adapterPeerIdRef: { current: string | null }
  isCurrentSession: () => boolean
}

export interface SessionActivationOptions extends CollaborationSessionStoreAccess {
  sessionId: string
  resumeId: string
  userId: string
  userName: string
  role: CollaborationRole
}

export interface CollaborationActivationResult {
  inbox?: import('./rich-text').RichTextInbox
  callbacks: CollaborationCallbacks
  sessionId: string
  resumeId: string
  role: CollaborationRole
  self: CollaborationSelf
  peers: CollaborationPeer[]
  shareUrl: string
  room: import('./ui').CollaborationRoom | null
}

export type CreateSessionCallbacks = (
  options: SessionCallbacksOptions,
) => CollaborationCallbacks
