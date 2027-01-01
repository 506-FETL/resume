import { COLLABORATION_CONNECTION_TIMEOUT_MS } from '../../../contracts/session'
import type { Awareness } from 'y-protocols/awareness'
import {
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness'
import {
  applyUpdate,
  encodeStateAsUpdate,
  encodeStateVector,
  decodeStateVector,
  type Doc,
} from 'yjs'
import { decodeBase64ToBytes, encodeBytesToBase64 } from '@/lib/data/base64'
import type { RichTextInbox } from '../../../contracts/rich-text'

type Packet = {
  kind: 'update' | 'awareness' | 'step1' | 'step2'
  data: string
  vector?: string
  clientId: number
}

export class SupabaseYjsProvider {
  private detach?: () => void
  private synced = false
  private finishSync?: (synced: boolean) => void
  private clients = new Map<string, number>()

  private readonly inbox: RichTextInbox
  private readonly doc: Doc
  private readonly canAnswerSync: () => boolean
  readonly awareness: Awareness

  constructor(
    inbox: RichTextInbox,
    doc: Doc,
    awareness: Awareness,
    canAnswerSync = () => true,
  ) {
    this.inbox = inbox
    this.doc = doc
    this.awareness = awareness
    this.canAnswerSync = canAnswerSync
  }

  private readonly update = (bytes: Uint8Array, origin: unknown) => {
    if (origin !== this && origin !== 'initial-load') this.send('update', bytes)
  }

  private readonly cursor = (_changes: unknown, origin: unknown) => {
    if (origin !== this) this.sendCursor()
  }

  private sendCursor() {
    this.send(
      'awareness',
      encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
    )
  }

  private send(
    kind: Packet['kind'],
    bytes: Uint8Array,
    target?: string,
    vector?: Uint8Array,
  ) {
    this.inbox.send({
      kind,
      clientId: this.doc.clientID,
      data: encodeBytesToBase64(bytes),
      vector: vector && encodeBytesToBase64(vector),
      target,
    })
  }

  connect() {
    this.doc.on('update', this.update)
    this.awareness.on('update', this.cursor)

    this.detach = this.inbox.listen({
      ready: () => {
        this.send('step1', encodeStateVector(this.doc))
        this.sendCursor()
      },
      packet: (sender, packet) => {
        try {
          this.receive(sender, packet)
        } catch {
          console.warn('已忽略无效的协作消息')
        }
      },
      leave: (sender) => {
        const id = this.clients.get(sender)

        if (id !== undefined) removeAwarenessStates(this.awareness, [id], this)

        this.clients.delete(sender)

        if (!this.inbox.peerCount()) this.finishSync?.(false)
      },
    })
  }

  private receive(sender: string, raw: unknown) {
    if (!raw || typeof raw !== 'object') return

    const { kind, clientId, data, vector } = raw as Packet

    if (
      typeof data !== 'string' ||
      !Number.isSafeInteger(clientId) ||
      clientId === this.doc.clientID
    )
      return

    const bytes = decodeBase64ToBytes(data)

    if (kind === 'awareness') {
      applyAwarenessUpdate(this.awareness, bytes, this)
      this.clients.set(sender, clientId)

      const states = this.awareness.getStates()
      const userId = states.get(clientId)?.user?.id

      if (!userId) return

      // 同一人重新加入时，仅保留最新收到的光标。
      for (const [id, state] of states) {
        if (
          id !== this.doc.clientID &&
          id !== clientId &&
          state.user?.id === userId
        )
          removeAwarenessStates(this.awareness, [id], this)
      }
    } else if (kind === 'step1' && this.canAnswerSync()) {
      this.send(
        'step2',
        encodeStateAsUpdate(this.doc, bytes),
        sender,
        encodeStateVector(this.doc),
      )

      this.sendCursor()
    } else if (kind === 'step2' && typeof vector === 'string') {
      const remote = decodeBase64ToBytes(vector)

      decodeStateVector(remote)
      applyUpdate(this.doc, bytes, this)

      // 重连后也把本地尚未发送的编辑交给对方。
      const diff = encodeStateAsUpdate(this.doc, remote)

      if (diff.length > 2) this.send('update', diff, sender)

      this.synced = true
      this.finishSync?.(true)
    } else if (kind === 'update') {
      applyUpdate(this.doc, bytes, this)
    }
  }

  async waitForInitialSync() {
    if (this.synced) return true

    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(
        () => resolve(false),
        COLLABORATION_CONNECTION_TIMEOUT_MS,
      )

      this.finishSync = (synced) => {
        clearTimeout(timer)
        resolve(synced)
      }
    })
  }

  destroy() {
    removeAwarenessStates(this.awareness, [this.doc.clientID], this)
    this.detach?.()
    this.doc.off('update', this.update)
    this.awareness.off('update', this.cursor)
    this.finishSync?.(false)
  }
}
