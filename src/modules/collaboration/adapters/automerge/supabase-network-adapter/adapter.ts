import type { RichTextInbox } from '../../../contracts/rich-text'
import type { CollaborationRoom } from '../../../contracts/ui'
import supabase from '@/lib/transport/supabase/client'
import type { Message, PeerId, PeerMetadata } from '@automerge/automerge-repo'
import { NetworkAdapter } from '@automerge/automerge-repo'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  CollaborationCallbacks,
  CollaborationPeer,
} from '@/modules/resume/contracts/collaboration'
import { COLLAB_CURSOR_EVENT } from '../../cursor/constants'
import {
  COLLAB_UI_ACTION_EVENT,
  COLLAB_UI_STATE_EVENT,
} from '../../ui-channel/constants'
import { createRealtimeUserId } from '../../shared/realtime-user'
import {
  decodeSyncMessage,
  encodeSyncMessage,
  unsubscribe,
} from './transport-helpers'

type Member = {
  peerId: string
  metadata: Record<string, unknown>
  connectionId: number
}

export class SupabaseNetworkAdapter extends NetworkAdapter {
  private channel: RealtimeChannel | null = null
  private readonly channelName: string
  private callbacks: CollaborationCallbacks
  private localDocumentId: string
  private peers = new Map<string, Member>()
  private ready = false
  private closed = false
  private readyWaiters = new Set<() => void>()
  private richTextListener?: Parameters<RichTextInbox['listen']>[0]
  readonly room: CollaborationRoom = {
    id: createRealtimeUserId(),
    send: ({ event, payload }) => {
      // 光标和界面状态随下一次操作刷新，不中断正文协作。
      if (this.ready)
        this.channel
          ?.send({ type: 'broadcast', event, payload })
          .catch(() => {})
    },
  }
  readonly richText: RichTextInbox = {
    peerCount: () => this.peers.size,
    send: (packet) => {
      // 富文本光标与选区随后续操作刷新，发送失败不中断正文协作。
      if (packet.kind === 'awareness') {
        if (this.ready)
          this.channel
            ?.send({
              type: 'broadcast',
              event: 'yjs-packet',
              payload: { senderId: this.peerId, packet },
            })
            .catch(() => {})

        return
      }

      this.broadcast('yjs-packet', { senderId: this.peerId, packet })
    },
    listen: (listener) => {
      if (!this.ready) throw new Error('协作频道未就绪')

      this.richTextListener = listener
      listener.ready()

      return () => {
        this.richTextListener = undefined
      }
    },
  }

  constructor(
    sessionId: string,
    localDocumentId: string,
    callbacks: CollaborationCallbacks = {},
  ) {
    super()
    this.channelName = 'collab:' + sessionId
    this.localDocumentId = localDocumentId
    this.callbacks = callbacks
  }

  setCallbacks(callbacks: CollaborationCallbacks) {
    this.callbacks = callbacks
  }
  setLocalDocumentId(documentId: string) {
    this.localDocumentId = documentId
  }
  getChannelName() {
    return this.channelName
  }
  isReady() {
    return this.ready
  }
  getPeers(): CollaborationPeer[] {
    return Array.from(this.peers, ([peerId, { metadata }]) => ({
      peerId,
      metadata: { ...metadata },
    }))
  }

  whenReady() {
    if (this.ready || this.closed) return Promise.resolve()

    return new Promise<void>((resolve) => {
      this.readyWaiters.add(resolve)
    })
  }

  private settle() {
    this.readyWaiters.forEach((resolve) => resolve())
    this.readyWaiters.clear()
  }

  connect(peerId: PeerId, peerMetadata?: PeerMetadata) {
    if (this.channel) this.disconnect()

    this.closed = false
    this.peerId = peerId
    this.peerMetadata = peerMetadata

    const channel = supabase.channel(this.channelName, {
      config: {
        private: true,
        broadcast: { self: false },
        presence: { key: peerId },
      },
    })

    this.channel = channel

    channel.on('presence', { event: 'sync' }, () => {
      if (this.channel !== channel) return

      const members = Object.values(channel.presenceState<Member>()).flat()

      // 等本端出现在初始成员列表里再决定重连时是否要向同伴请求正文。
      if (!members.some((member) => member.peerId === peerId)) return

      const joined = !this.ready

      this.ready = true
      this.updatePeers(members)

      if (joined) {
        this.settle()
        this.callbacks.onChannelReady?.(this.channelName)
      }
    })

    channel.on('broadcast', { event: '*' }, ({ event, payload }) => {
      if (this.channel !== channel || !payload) return
      if (event === 'automerge-control') {
        if ('collab:' + payload.sessionId === this.channelName && payload.type)
          this.callbacks.onControlMessage?.({
            type: payload.type,
            data: payload.data,
          })

        return
      }
      if (!this.ready || payload.senderId === peerId) return
      if (
        event === COLLAB_CURSOR_EVENT &&
        payload.user?.id !== this.room.id &&
        payload.position &&
        payload.user
      )
        this.room.cursor?.move(payload)
      if (
        event === COLLAB_UI_STATE_EVENT &&
        payload.userId !== this.room.id &&
        payload.state
      )
        this.room.ui?.state(payload)
      if (
        event === COLLAB_UI_ACTION_EVENT &&
        payload.userId !== this.room.id &&
        payload.action
      )
        this.room.ui?.action(payload)
      if (typeof payload.senderId !== 'string') return
      if (event === 'yjs-packet') {
        if (!payload.packet?.target || payload.packet.target === peerId)
          this.richTextListener?.packet(payload.senderId, payload.packet)
      }
      if (
        event === 'automerge-sync' &&
        payload.targetId === peerId &&
        typeof payload.message === 'string'
      ) {
        try {
          this.emit(
            'message',
            decodeSyncMessage(payload, peerId, this.localDocumentId),
          )
        } catch {
          console.warn('已忽略无效的协作消息')
        }
      }
    })

    channel.subscribe((status) => {
      if (this.channel !== channel) return
      if (status !== 'SUBSCRIBED') return this.fail(channel)

      channel
        .track({
          peerId,
          connectionId: this.room.id,
          metadata: { ...peerMetadata, ...this.callbacks.presenceMetadata },
        })
        .then(
          (status) => {
            if (status !== 'ok') this.fail(channel)
          },
          () => this.fail(channel),
        )
    })
  }

  private updatePeers(members: Member[]) {
    const active = new Set<string>()

    for (const member of members) {
      const { peerId, metadata } = member

      if (
        peerId === this.peerId ||
        typeof peerId !== 'string' ||
        typeof metadata?.userId !== 'string'
      )
        continue

      active.add(peerId)

      if (this.peers.has(peerId)) continue

      this.peers.set(peerId, member)

      this.emit('peer-candidate', {
        peerId: peerId as PeerId,
        peerMetadata: metadata,
      })

      this.callbacks.onPeerJoin?.({ peerId, metadata })
      this.room.cursor?.join()
      this.room.ui?.join()
    }

    for (const [peerId, member] of this.peers) {
      if (active.has(peerId)) continue

      this.peers.delete(peerId)
      this.emit('peer-disconnected', { peerId: peerId as PeerId })
      this.richTextListener?.leave(peerId)
      this.callbacks.onPeerLeave?.({ peerId })
      this.room.cursor?.leave(member.connectionId)
      this.room.ui?.leave(member.connectionId)
    }
  }

  send(message: Message) {
    if (message.data)
      this.broadcast('automerge-sync', {
        senderId: this.peerId,
        ...encodeSyncMessage(message),
      })
  }

  private broadcast(event: string, payload: object) {
    const channel = this.channel

    if (!this.ready || !channel) return

    channel.send({ type: 'broadcast', event, payload }).then(
      (status) => {
        if (status !== 'ok') this.fail(channel)
      },
      () => this.fail(channel),
    )
  }

  private fail(channel: RealtimeChannel) {
    if (this.channel !== channel) return

    this.disconnect()
    this.callbacks.onDisconnect?.()
  }

  disconnect() {
    if (this.closed) return

    const channel = this.channel

    this.channel = null
    this.ready = false
    this.closed = true
    this.richTextListener = undefined

    for (const peerId of this.peers.keys())
      this.emit('peer-disconnected', { peerId: peerId as PeerId })
    this.peers.clear()

    if (channel) unsubscribe(channel)

    this.settle()
    this.emit('close')
  }
}
