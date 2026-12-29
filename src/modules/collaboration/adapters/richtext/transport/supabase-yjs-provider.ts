import { toast } from 'sonner'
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

// Realtime 的 256 KiB 限制包含外层信封。按 ASCII 切分，避免截断 UTF-8。
const PART = 120_000
const MAX_PARTS = 48
const MAX_PENDING = 8

function empty(bytes: Uint8Array) {
  return !bytes.length || (bytes.length === 2 && !bytes[0] && !bytes[1])
}

interface Assembly {
  parts: Map<number, string>
  count: number
  timer: ReturnType<typeof setTimeout>
}

type Packet = {
  kind: 'update' | 'awareness' | 'step1' | 'step2' | 'ack'
  data: string
  vector?: string
  clientId: number
}

export class SupabaseYjsProvider {
  private detach?: () => void
  private connected = false
  private destroyed = false
  private synced = false
  private requestId?: string
  private receivedParts = 0
  private acknowledged = false
  private assemblies = new Map<string, Assembly>()
  private clients = new Map<string, number>()
  private waiters = new Set<() => void>()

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

  private sendCursor(target?: string) {
    this.send(
      'awareness',
      encodeAwarenessUpdate(this.awareness, [this.doc.clientID]),
      { target },
    )
  }

  private send(
    kind: Packet['kind'],
    bytes: Uint8Array,
    {
      target,
      vector,
      replyTo,
      retry,
    }: {
      target?: string
      vector?: Uint8Array
      replyTo?: string
      retry?: boolean
    } = {},
  ) {
    if (!this.connected || this.destroyed) return

    const encoded = JSON.stringify({
      kind,
      clientId: this.doc.clientID,
      data: encodeBytesToBase64(bytes),
      vector: vector && encodeBytesToBase64(vector),
    })

    const count = Math.ceil(encoded.length / PART)

    if (count > MAX_PARTS) {
      toast.error('协作内容过大，尚未同步。请保存并重新开启协作')

      return
    }

    const id = crypto.randomUUID()

    if (kind === 'step1') this.requestId = id

    for (let index = 0; index < count; index++) {
      this.inbox.send({
        id,
        kind,
        target,
        replyTo,
        retry,
        count,
        index,
        part: encoded.slice(index * PART, (index + 1) * PART),
      })
    }
  }

  connect() {
    if (this.destroyed || this.detach) return

    this.doc.on('update', this.update)
    this.awareness.on('update', this.cursor)

    this.detach = this.inbox.listen({
      ready: () => {
        this.clearAssemblies()
        this.connected = true
        this.acknowledged = false
        this.synced = false
        this.requestSync()
        this.sendCursor()
        this.wake()
      },
      packet: (sender, packet) => {
        if (this.destroyed || !this.connected) return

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
      },
    })
  }

  private requestSync(retry?: boolean) {
    this.send('step1', encodeStateVector(this.doc), { retry })
  }

  private receive(sender: string, raw: unknown) {
    if (!raw || typeof raw !== 'object') return

    const { id, kind, index, count, part, replyTo } = raw as Record<
      string,
      unknown
    >

    if (
      (kind === 'step2' || kind === 'ack') &&
      (!this.requestId || replyTo !== this.requestId)
    )
      return

    if (
      typeof id !== 'string' ||
      id.length > 64 ||
      typeof part !== 'string' ||
      part.length > PART ||
      typeof count !== 'number' ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > MAX_PARTS ||
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= count
    )
      return

    let message = part

    if (count > 1) {
      const key = JSON.stringify([sender, kind, id, replyTo])
      let group = this.assemblies.get(key)

      if (!group) {
        if (this.assemblies.size >= MAX_PENDING) return

        group = {
          parts: new Map(),
          count,
          timer: setTimeout(() => {
            this.assemblies.delete(key)

            if (kind !== 'awareness') this.requestSync()
          }, 30_000),
        }

        this.assemblies.set(key, group)
      }
      if (group.count !== count || group.parts.has(index)) return
      if (kind === 'step2') this.receivedParts++

      group.parts.set(index, part)

      if (group.parts.size !== count) return

      clearTimeout(group.timer)
      this.assemblies.delete(key)

      const { parts } = group

      message = Array.from({ length: count }, (_, i) => parts.get(i)).join('')
    }

    const packet = JSON.parse(message) as Packet

    if (
      packet.kind !== kind ||
      typeof packet.data !== 'string' ||
      !Number.isSafeInteger(packet.clientId) ||
      packet.clientId === this.doc.clientID
    )
      return

    const data = decodeBase64ToBytes(packet.data)

    if (kind === 'awareness') {
      applyAwarenessUpdate(this.awareness, data, this)
      this.clients.set(sender, packet.clientId)

      return
    }
    if (kind === 'step1') {
      if (!data.length || !this.canAnswerSync()) return

      decodeStateVector(data)

      const diff = encodeStateAsUpdate(this.doc, data)

      // 无差异时只确认向量，不能把空更新当作接收到了远端正文。
      if (empty(diff))
        this.send('ack', encodeStateVector(this.doc), {
          target: sender,
          replyTo: id,
        })
      else
        this.send('step2', diff, {
          target: sender,
          vector: encodeStateVector(this.doc),
          replyTo: id,
        })

      this.sendCursor(sender)

      return
    }
    if (kind === 'ack') {
      decodeStateVector(data)
      this.reply(sender, data)
      this.requestId = undefined
      this.acknowledged = true
      this.wake()

      return
    }
    if ((kind !== 'update' && kind !== 'step2') || empty(data)) return

    applyUpdate(this.doc, data, this)

    if (kind === 'step2' && typeof packet.vector === 'string')
      this.reply(sender, decodeBase64ToBytes(packet.vector))

    // 增量更新可能先于完整的首次同步抵达，不能据此开放编辑。
    if (kind === 'step2') {
      this.requestId = undefined
      this.synced = true
      this.wake()
    }
  }

  private reply(sender: string, vector: Uint8Array) {
    const diff = encodeStateAsUpdate(this.doc, vector)

    if (!empty(diff)) this.send('update', diff, { target: sender })
  }

  private wake() {
    for (const done of this.waiters) done()
  }

  private wait(ms: number) {
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        this.waiters.delete(done)
        resolve()
      }

      const timer = setTimeout(done, ms)

      this.waiters.add(done)
    })
  }

  async waitForInitialSync(
    presenceTimeoutMs = 3000,
    syncTimeoutMs = 1500,
    requirePeer = false,
  ) {
    if (!this.connected && !this.destroyed) await this.wait(presenceTimeoutMs)
    if (this.destroyed || this.synced || this.acknowledged) return
    if (!requirePeer && this.getRemotePeerCount() === 0) return

    // 大文档经同一租约队列逐片送达。新分片续期，重复片和无关增量不延长等待。
    const deadline = Date.now() + 30_000
    let retried = false

    while (!this.destroyed && !this.hasHandshake() && Date.now() < deadline) {
      const progress = this.receivedParts

      await this.wait(Math.min(syncTimeoutMs, deadline - Date.now()))

      if (this.hasHandshake() || this.destroyed || Date.now() >= deadline)
        return
      if (this.receivedParts !== progress) continue
      if (retried) return

      retried = true
      this.requestSync(true)
    }
  }

  hasReceivedRemoteSync() {
    return this.synced
  }
  hasHandshake() {
    return this.synced || this.acknowledged
  }
  isConnected() {
    return this.connected
  }
  getChannelName() {
    return this.inbox.topic()
  }
  getRemotePeerCount() {
    return this.connected ? this.inbox.peerCount() : 0
  }

  private clearAssemblies() {
    for (const group of this.assemblies.values()) clearTimeout(group.timer)
    this.assemblies.clear()
  }

  destroy() {
    if (this.destroyed) return

    removeAwarenessStates(this.awareness, [this.doc.clientID], this)
    this.destroyed = true
    this.connected = false
    this.detach?.()
    this.doc.off('update', this.update)
    this.awareness.off('update', this.cursor)

    this.clearAssemblies()
    this.clients.clear()
    this.wake()
  }
}
