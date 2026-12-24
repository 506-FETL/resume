export interface CollaborationPeer {
  peerId: string
  metadata?: Record<string, unknown>
}

export interface CollaborationCallbacks {
  authorization?: { protocolVersion: 1 | 2; leaseId: string | null }
  onDisconnect?: () => void
  onPeerJoin?: (payload: CollaborationPeer) => void
  onPeerLeave?: (payload: { peerId: string }) => void
  onChannelReady?: (channelName: string) => void
  onControlMessage?: (payload: {
    type: string
    data?: Record<string, unknown>
  }) => void
  presenceMetadata?: Record<string, unknown>
}
