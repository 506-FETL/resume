import type { RichTextInbox } from '../../../contracts/rich-text'
import supabase from '@/lib/transport/supabase/client'
import type { Message, PeerId, PeerMetadata } from '@automerge/automerge-repo'
import { NetworkAdapter } from '@automerge/automerge-repo'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  CollaborationCallbacks,
  CollaborationPeer,
} from '@/modules/resume/contracts/collaboration'
import {
  closeInbox,
  decodeSyncMessage,
  encodeSyncMessage,
  settleReadyWaiters,
  unsubscribe,
} from './transport-helpers'

export class SupabaseNetworkAdapter extends NetworkAdapter {
  private channel: RealtimeChannel | null = null
  peerId?: PeerId = undefined
  peerMetadata?: PeerMetadata = undefined
  private readonly resumeId: string
  private readonly sessionId: string
  private callbacks: CollaborationCallbacks = {}
  private channelName = ''
  private inboxId: string | null = null
  private heartbeat: ReturnType<typeof setTimeout> | null = null
  private peers = new Map<string, Record<string, unknown>>()
  private pending: ReturnType<typeof encodeSyncMessage>[] = []
  private sending = Promise.resolve()
  private caret?: RealtimeChannel
  private presenceMetadata: Record<string, unknown> = {}
  private richTextListener?: Parameters<RichTextInbox['listen']>[0]
  // 同一租约只打开一个私有收件箱。监听必须在 subscribe 之前注册。
  readonly richText: RichTextInbox = {
    // 刷新后旧连接会短暂留在成员列表。恢复正文只需等其他用户应答。
    peerCount: () =>
      [...this.peers.values()].filter(
        (peer) => peer.userId !== this.presenceMetadata.userId,
      ).length,
    send: (packet) => {
      if (packet.kind === 'awareness') {
        this.caret?.send({
          type: 'broadcast',
          event: 'awareness',
          payload: { senderId: this.peerId, packet },
        })
      } else {
        this.enqueue('send_resume_yjs_packet', { p_packet: packet })
      }
    },
    listen: (listener) => {
      if (!this.ready || !this.inboxId) throw new Error('协作收件箱未就绪')

      this.richTextListener = listener

      const caret = supabase.channel('editor-caret:' + this.sessionId, {
        config: { private: true, broadcast: { self: false } },
      })

      caret.on('broadcast', { event: 'awareness' }, ({ payload }) => {
        if (
          payload?.packet?.kind === 'awareness' &&
          typeof payload.senderId === 'string'
        )
          listener.packet(payload.senderId, payload.packet)
      })

      caret.subscribe((status) => {
        this.caret = status === 'SUBSCRIBED' ? caret : undefined
      })

      listener.ready()

      return () => {
        this.caret = undefined
        unsubscribe(caret)

        if (this.richTextListener === listener)
          this.richTextListener = undefined
      }
    },
  }
  private ready = false
  private localDocumentId: string
  private connectionGeneration = 0
  private readyWaiters = new Set<() => void>()
  private closed = false

  constructor(
    resumeId: string,
    sessionId: string,
    localDocumentId: string,
    callbacks: CollaborationCallbacks = {},
  ) {
    super()
    this.resumeId = resumeId
    this.sessionId = sessionId
    this.localDocumentId = localDocumentId
    this.setCallbacks(callbacks)
  }

  setCallbacks(callbacks: CollaborationCallbacks) {
    this.callbacks = callbacks
    this.presenceMetadata = callbacks.presenceMetadata ?? {}
  }

  setLocalDocumentId(documentId: string) {
    this.localDocumentId = documentId
  }

  isReady(): boolean {
    return this.ready
  }

  getPeers(): CollaborationPeer[] {
    return Array.from(this.peers, ([peerId, metadata]) => ({
      peerId,
      metadata: { ...metadata },
    }))
  }

  whenReady() {
    if (this.ready || this.closed) {
      return Promise.resolve()
    }

    return new Promise<void>((resolve) => {
      this.readyWaiters.add(resolve)
    })
  }

  connect(peerId: PeerId, peerMetadata?: PeerMetadata) {
    if (this.connectionGeneration > 0) {
      this.disconnect()
    }

    const generation = ++this.connectionGeneration

    this.closed = false
    this.peerId = peerId
    this.peerMetadata = peerMetadata
    this.openConnection(generation).catch(() => this.failConnection(generation))
  }

  private async openConnection(generation: number) {
    const authorization = this.callbacks.authorization

    if (!authorization) {
      throw new Error('协作租约缺失')
    }

    const { data, error } = await supabase.rpc('open_resume_editor_inbox', {
      p_session_id: this.sessionId,
      p_resume_id: this.resumeId,
      p_peer_id: String(this.peerId),
      p_protocol_version: authorization.protocolVersion,
      p_lease_id: authorization.leaseId,
      p_metadata: { ...this.peerMetadata, ...this.presenceMetadata },
    })

    if (
      error ||
      !data?.inboxId ||
      data.topic !== `automerge:inbox:${data.inboxId}`
    ) {
      throw error || new Error('协作频道授权失败')
    }
    if (generation !== this.connectionGeneration || this.closed) {
      closeInbox(data.inboxId)

      return
    }

    this.inboxId = data.inboxId
    this.channelName = data.topic

    const channel = supabase.channel(this.channelName, {
      config: { private: true, broadcast: { self: false } },
    })

    this.channel = channel

    channel.on('broadcast', { event: 'yjs-packet' }, ({ payload }) => {
      if (
        !this.isCurrentConnection(channel, generation) ||
        payload?.sessionId !== this.sessionId ||
        typeof payload.senderId !== 'string' ||
        payload.senderId === this.peerId
      )
        return

      this.richTextListener?.packet(payload.senderId, payload.packet)
    })

    this.registerSyncBroadcast(channel, generation)
    this.registerControlBroadcast(channel, generation)
    this.subscribeToChannel(channel, generation)
  }

  disconnect() {
    const channel = this.channel
    const inboxId = this.inboxId
    const wasOpen = !this.closed

    ++this.connectionGeneration
    this.channel = null
    this.inboxId = null
    this.ready = false
    this.closed = true
    this.pending = []
    this.sending = Promise.resolve()

    if (this.heartbeat) {
      clearTimeout(this.heartbeat)
      this.heartbeat = null
    }

    for (const peerId of this.peers.keys()) {
      this.emit('peer-disconnected', { peerId: peerId as PeerId })
    }

    this.peers.clear()
    this.richTextListener = undefined

    if (channel) {
      unsubscribe(channel)
    }
    if (inboxId) {
      closeInbox(inboxId)
    }

    settleReadyWaiters(this.readyWaiters)

    if (wasOpen) {
      this.emit('close')
    }
  }

  private failConnection(generation: number) {
    if (generation !== this.connectionGeneration || this.closed) {
      return
    }

    this.disconnect()
    this.callbacks.onDisconnect?.()
  }

  send(message: Message) {
    if (!this.ready || !message.data) {
      return
    }

    const batch = this.pending

    batch.push(encodeSyncMessage(message, this.localDocumentId))

    if (batch.length === 32) this.pending = []
    if (batch.length === 1)
      this.enqueue('send_automerge_sync_batch', { p_payloads: batch })
  }

  private enqueue(method: string, params: Record<string, unknown>) {
    const inbox = this.inboxId
    const generation = this.connectionGeneration

    this.sending = this.sending
      .then(async () => {
        if (!inbox || inbox !== this.inboxId) return
        if (params.p_payloads === this.pending) this.pending = []

        const { error } = await supabase.rpc(method, {
          p_inbox_id: inbox,
          ...params,
        })

        if (error) throw error
      })
      .catch(() => this.failConnection(generation))
  }

  getChannelName() {
    return this.channelName
  }

  private registerSyncBroadcast(channel: RealtimeChannel, generation: number) {
    channel.on('broadcast', { event: 'automerge-sync' }, (payload) => {
      if (!this.isCurrentConnection(channel, generation)) {
        return
      }

      const incoming = payload.payload || {}

      if (
        incoming.sessionId !== this.sessionId ||
        typeof incoming.senderId !== 'string' ||
        typeof incoming.userId !== 'string' ||
        typeof incoming.message !== 'string' ||
        incoming.senderId === String(this.peerId)
      ) {
        return
      }

      this.rememberPeer(incoming.senderId, {
        ...incoming.metadata,
        userId: incoming.userId,
      })

      if (incoming.targetId && incoming.targetId !== this.peerId) {
        return
      }

      try {
        this.emit(
          'message',
          decodeSyncMessage(incoming, this.peerId!, this.localDocumentId),
        )
      } catch {
        // 无法解码的消息不交给当前文档。
      }
    })
  }

  private registerControlBroadcast(
    channel: RealtimeChannel,
    generation: number,
  ) {
    channel.on('broadcast', { event: 'automerge-control' }, (payload) => {
      if (!this.isCurrentConnection(channel, generation)) {
        return
      }

      const { type, data, sessionId } = payload.payload || {}

      if (sessionId !== this.sessionId) {
        return
      }

      if (type) {
        this.callbacks.onControlMessage?.({ type, data })
      }
    })
  }

  // Presence metadata is client-controlled. Discover peers only through the RPC.
  private rememberPeer(peerId: string, metadata: Record<string, unknown>) {
    if (peerId === String(this.peerId) || this.peers.has(peerId)) {
      return
    }

    this.peers.set(peerId, metadata)

    this.emit('peer-candidate', {
      peerId: peerId as PeerId,
      peerMetadata: metadata,
    })

    this.callbacks.onPeerJoin?.({ peerId, metadata })
  }

  private async refreshPeers(channel: RealtimeChannel, generation: number) {
    const { data, error } = await supabase.rpc('refresh_automerge_peer', {
      p_inbox_id: this.inboxId,
    })

    if (!this.isCurrentConnection(channel, generation)) {
      return
    }
    if (error || !Array.isArray(data)) {
      throw error || new Error('协作租约验证失败')
    }

    const activePeers = new Set<string>()

    for (const peer of data) {
      if (
        typeof peer.peerId !== 'string' ||
        !peer.metadata ||
        typeof peer.metadata.userId !== 'string'
      ) {
        throw new Error('协作成员数据无效')
      }

      activePeers.add(peer.peerId)
      this.rememberPeer(peer.peerId, peer.metadata)
    }

    for (const peerId of this.peers.keys()) {
      if (!activePeers.has(peerId)) {
        this.peers.delete(peerId)
        this.emit('peer-disconnected', { peerId: peerId as PeerId })
        this.richTextListener?.leave(peerId)
        this.callbacks.onPeerLeave?.({ peerId })
      }
    }

    this.heartbeat = setTimeout(() => {
      this.refreshPeers(channel, generation).catch(() =>
        this.failConnection(generation),
      )
    }, 45_000)
  }

  private subscribeToChannel(channel: RealtimeChannel, generation: number) {
    channel.subscribe((status) => {
      if (!this.isCurrentConnection(channel, generation)) {
        return
      }
      if (status !== 'SUBSCRIBED') {
        this.failConnection(generation)

        return
      }

      this.ready = true

      this.refreshPeers(channel, generation)
        .then(() => {
          if (!this.isCurrentConnection(channel, generation)) {
            return
          }

          settleReadyWaiters(this.readyWaiters)
          this.callbacks.onChannelReady?.(this.channelName)
        })
        .catch(() => this.failConnection(generation))
    })
  }

  private isCurrentConnection(channel: RealtimeChannel, generation: number) {
    return this.channel === channel && this.connectionGeneration === generation
  }
}
