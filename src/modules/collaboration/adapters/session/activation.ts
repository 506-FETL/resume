import type {
  CollaborationActivationResult,
  CreateSessionCallbacks,
  SessionActivationOptions,
} from '../../contracts/session'
import type { SessionConnection } from '../../contracts/document'
import { getParticipantColor } from '../../domain/participant-color'
import {
  buildCollaborationRoomName,
  buildCollaborationShareUrl,
} from '../shared/session'

export interface DocumentSessionOptions extends SessionActivationOptions {
  getDocumentManager: () => SessionConnection | null
  isCurrentSession: () => boolean
}

const COLLABORATION_CONNECTION_TIMEOUT_MS = 12_000

export async function connectDocumentSession(
  options: DocumentSessionOptions,
  createCallbacks: CreateSessionCallbacks,
): Promise<CollaborationActivationResult> {
  const {
    sessionId,
    resumeId,
    userId,
    userName,
    role,
    getState,
    setState,
    getDocumentManager,
    isCurrentSession,
  } = options

  const docManager = getDocumentManager()

  if (!docManager) {
    throw new Error('文档尚未初始化，无法开启协作')
  }

  const color = getParticipantColor(userId)
  const identity = { userId, userName, color }

  const adapterPeerIdRef = { current: null as string | null }

  const callbacks = createCallbacks({
    role,
    identity,
    getState,
    setState,
    adapterPeerIdRef,
    isCurrentSession,
  })

  const state = getState()

  const protocolVersion =
    role === 'host'
      ? state.commentProtocolVersion
      : state.commentAccess?.protocolVersion

  if (!protocolVersion) {
    throw new Error('协作租约尚未就绪')
  }

  callbacks.authorization = {
    protocolVersion,
    leaseId:
      role === 'host'
        ? state.commentHostLeaseId
        : (state.commentAccess?.memberLeaseId ?? null),
  }

  const { adapter, activationId } = await docManager.enableCollaboration(
    sessionId,
    callbacks,
  )

  adapterPeerIdRef.current = adapter.peerId || null

  let timeout: ReturnType<typeof setTimeout> | null = null

  try {
    await Promise.race([
      adapter.whenReady(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error('协作实时频道连接超时')),
          COLLABORATION_CONNECTION_TIMEOUT_MS,
        )
      }),
    ])

    if (!adapter.isReady()) {
      throw new Error('协作实时频道在就绪前已断开')
    }

    adapterPeerIdRef.current = adapter.peerId || null

    return {
      activationId,
      inbox: adapter.richText,
      sessionId,
      resumeId,
      role,
      self: {
        peerId: adapterPeerIdRef.current,
        ...identity,
      },
      peers: adapter.getPeers(),
      shareUrl: buildCollaborationShareUrl(
        resumeId,
        sessionId,
        docManager.getDocumentUrl() || undefined,
      ),
      roomName: buildCollaborationRoomName(resumeId, sessionId),
    }
  } catch (error) {
    docManager.disableCollaboration(activationId)

    throw error
  } finally {
    if (timeout) {
      clearTimeout(timeout)
    }
  }
}
