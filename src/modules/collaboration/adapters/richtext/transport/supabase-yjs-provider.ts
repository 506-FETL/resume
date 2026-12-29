import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Awareness } from 'y-protocols/awareness'
import type { Doc } from 'yjs'
import {
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness'
import { applyUpdate, encodeStateAsUpdate, encodeStateVector } from 'yjs'
import { decodeBase64ToBytes, encodeBytesToBase64 } from '@/lib/data/base64'
import supabase from '@/lib/transport/supabase/client'

interface YjsUpdateBroadcast {
  payload?: { update?: unknown }
}

interface YjsSyncStep1Broadcast {
  payload?: {
    stateVector?: unknown
    from?: unknown
  }
}

interface YjsSyncStep2Broadcast {
  payload?: {
    update?: unknown
    from?: unknown
    to?: unknown
    stateVector?: unknown
  }
}

interface YjsPresence {
  clientId?: unknown
}

function isEmptyYjsUpdate(update: Uint8Array): boolean {
  return (
    update.byteLength === 0 ||
    (update.byteLength <= 2 &&
      update[0] === 0 &&
      (update.byteLength < 2 || update[1] === 0))
  )
}

/**
 * 在 Supabase Realtime broadcast 之上同步一个 `Y.Doc` 与其 `Awareness`。
 *
 * 与 Automerge 的 `SupabaseNetworkAdapter` 平行，使用独立频道
 * `yjs:resume:<resumeId>:<sessionId>`。
 *
 * - 文档同步：本地 `doc.update`（非本 provider 应用）→ 广播二进制 `yjs-update`；
 *   收远端更新 → `applyUpdate(doc, bytes, this)`（origin=this 防回环）。
 * - 两步状态向量同步：订阅/重连后发 `yjs-sync-step-1`（携带 stateVector）；
 *   在场对端回 `yjs-sync-step-2`（仅携带对方缺失的增量 + 自身 stateVector）；
 *   发起方据此补发自身独有的离线增量，1 RTT 内双向收敛且避免全员回发全量。
 * - awareness：本地变化 → 广播 `encodeAwarenessUpdate`；收远端 → `applyAwarenessUpdate`。
 * - presence：监听 `sync` / `leave`，供重连判定在场人数并即时移除离线光标。
 */
export class SupabaseYjsProvider {
  readonly awareness: Awareness
  private readonly doc: Doc
  private readonly channelName: string
  private channel: RealtimeChannel | null = null
  private connected = false
  private listenersAttached = false
  private presenceSynced = false
  private remoteSyncReceived = false
  private destroyed = false

  private syncWaiters: Array<() => void> = []
  private presenceWaiters: Array<() => void> = []

  private readonly onDocUpdate: (update: Uint8Array, origin: unknown) => void
  private readonly onAwarenessUpdate: (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => void

  constructor(
    resumeId: string,
    sessionId: string,
    doc: Doc,
    awareness: Awareness,
  ) {
    this.doc = doc
    this.awareness = awareness
    this.channelName = `yjs:resume:${resumeId}:${sessionId}`

    this.onDocUpdate = (update, origin) => {
      if (origin === this || origin === 'initial-load') {
        return
      }

      this.broadcast('yjs-update', { update: encodeBytesToBase64(update) })
    }

    this.onAwarenessUpdate = ({ added, updated, removed }, origin) => {
      if (origin === 'remote') {
        return
      }

      const changed = [...added, ...updated, ...removed]

      this.broadcast('yjs-awareness', {
        update: encodeBytesToBase64(
          encodeAwarenessUpdate(this.awareness, changed),
        ),
      })
    }
  }

  connect(): void {
    if (this.channel || this.destroyed) {
      return
    }

    const channel = supabase.channel(this.channelName)

    this.channel = channel

    channel.on(
      'broadcast',
      { event: 'yjs-update' },
      (payload: YjsUpdateBroadcast) => {
        const b64 = payload?.payload?.update

        if (typeof b64 === 'string') {
          applyUpdate(this.doc, decodeBase64ToBytes(b64), this)
          this.markRemoteSyncReceived()
        }
      },
    )

    channel.on(
      'broadcast',
      { event: 'yjs-awareness' },
      (payload: YjsUpdateBroadcast) => {
        const b64 = payload?.payload?.update

        if (typeof b64 === 'string') {
          applyAwarenessUpdate(
            this.awareness,
            decodeBase64ToBytes(b64),
            'remote',
          )
        }
      },
    )

    // 两步同步 step 1：收到对端 stateVector，仅回发对方缺少的增量，并附带本端 stateVector 供其回推离线编辑
    channel.on(
      'broadcast',
      { event: 'yjs-sync-step-1' },
      (payload: YjsSyncStep1Broadcast) => {
        const svB64 = payload?.payload?.stateVector
        const from = payload?.payload?.from

        if (typeof svB64 !== 'string' || from === this.doc.clientID) {
          return
        }

        const remoteStateVector = decodeBase64ToBytes(svB64)
        const diff = encodeStateAsUpdate(this.doc, remoteStateVector)
        const localStateVector = encodeStateVector(this.doc)

        this.broadcast('yjs-sync-step-2', {
          update: encodeBytesToBase64(diff),
          stateVector: encodeBytesToBase64(localStateVector),
          from: this.doc.clientID,
          ...(typeof from === 'number' ? { to: from } : {}),
        })
      },
    )

    // 两步同步 step 2：应用远端补发增量；若携带对方 stateVector 且本端有其缺失的增量，单次回推（不附 stateVector，无乒乓）
    channel.on(
      'broadcast',
      { event: 'yjs-sync-step-2' },
      (payload: YjsSyncStep2Broadcast) => {
        const b64 = payload?.payload?.update
        const from = payload?.payload?.from
        const to = payload?.payload?.to
        const remoteSvB64 = payload?.payload?.stateVector

        if (from === this.doc.clientID) {
          return
        }

        if (typeof to === 'number' && to !== this.doc.clientID) {
          return
        }

        if (typeof b64 === 'string') {
          const bytes = decodeBase64ToBytes(b64)

          if (!isEmptyYjsUpdate(bytes)) {
            applyUpdate(this.doc, bytes, this)
          }

          this.markRemoteSyncReceived()
        }

        if (typeof remoteSvB64 === 'string') {
          const remoteStateVector = decodeBase64ToBytes(remoteSvB64)

          const missingOnRemote = encodeStateAsUpdate(
            this.doc,
            remoteStateVector,
          )

          if (!isEmptyYjsUpdate(missingOnRemote)) {
            this.broadcast('yjs-sync-step-2', {
              update: encodeBytesToBase64(missingOnRemote),
              from: this.doc.clientID,
              ...(typeof from === 'number' ? { to: from } : {}),
            })
          }
        }
      },
    )

    channel.on('presence', { event: 'sync' }, () => {
      this.presenceSynced = true
      this.flushWaiters(this.presenceWaiters)
    })

    // presence：peer 离开时立即移除其 awareness（本端渲染的远端光标）
    channel.on('presence', { event: 'leave' }, ({ leftPresences }) => {
      const leftClientIds = (leftPresences ?? [])
        .map((presence) => (presence as YjsPresence).clientId)
        .filter((id: unknown): id is number => typeof id === 'number')

      if (leftClientIds.length > 0) {
        removeAwarenessStates(this.awareness, leftClientIds, 'remote')
      }
    })

    channel.subscribe((status) => {
      if (this.destroyed || this.channel !== channel) {
        return
      }

      if (status !== 'SUBSCRIBED') {
        if (
          status === 'CLOSED' ||
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT'
        ) {
          this.connected = false
        }

        return
      }

      this.connected = true

      if (!this.listenersAttached) {
        this.doc.on('update', this.onDocUpdate)
        this.awareness.on('update', this.onAwarenessUpdate)
        this.listenersAttached = true
      }

      this.channel?.track({ clientId: this.doc.clientID }).catch(() => {})

      this.broadcast('yjs-sync-step-1', {
        stateVector: encodeBytesToBase64(encodeStateVector(this.doc)),
        from: this.doc.clientID,
      })
    })
  }

  isConnected(): boolean {
    return this.connected
  }

  hasReceivedRemoteSync(): boolean {
    return this.remoteSyncReceived
  }

  isPresenceSynced(): boolean {
    return this.presenceSynced
  }

  /**
   * 等待 presence 同步完成；若存在远端对等方则额外等待一次远端同步响应（有界超时，避免死等）。
   */
  async waitForInitialSync(
    presenceTimeoutMs = 3000,
    syncTimeoutMs = 1500,
  ): Promise<void> {
    if (this.destroyed) {
      return
    }

    if (!this.presenceSynced) {
      await this.waitWithTimeout(this.presenceWaiters, presenceTimeoutMs)
    }

    if (
      this.destroyed ||
      this.remoteSyncReceived ||
      this.getRemotePeerCount() === 0
    ) {
      return
    }

    await this.waitWithTimeout(this.syncWaiters, syncTimeoutMs)
  }

  getRemotePeerCount(): number {
    if (!this.channel) {
      return 0
    }

    const state = this.channel.presenceState() as Record<string, unknown[]>
    const total = Object.keys(state).length

    return Math.max(0, total - 1)
  }

  getChannelName(): string {
    return this.channelName
  }

  destroy(): void {
    this.destroyed = true

    try {
      removeAwarenessStates(this.awareness, [this.doc.clientID], 'local')
    } catch {
      // 忽略清理异常
    }

    if (this.listenersAttached) {
      this.doc.off('update', this.onDocUpdate)
      this.awareness.off('update', this.onAwarenessUpdate)
      this.listenersAttached = false
    }

    if (this.channel) {
      this.channel.unsubscribe()
      this.channel = null
    }

    this.connected = false
    this.flushWaiters(this.presenceWaiters)
    this.flushWaiters(this.syncWaiters)
  }

  private markRemoteSyncReceived(): void {
    if (!this.remoteSyncReceived) {
      this.remoteSyncReceived = true
      this.flushWaiters(this.syncWaiters)
    }
  }

  private flushWaiters(list: Array<() => void>): void {
    while (list.length > 0) {
      const resolve = list.shift()

      resolve?.()
    }
  }

  private waitWithTimeout(
    list: Array<() => void>,
    timeoutMs: number,
  ): Promise<void> {
    return new Promise((resolve) => {
      let settled = false

      const done = () => {
        if (settled) return

        settled = true
        clearTimeout(timer)
        resolve()
      }

      const timer = setTimeout(() => {
        const index = list.indexOf(done)

        if (index >= 0) list.splice(index, 1)

        done()
      }, timeoutMs)

      list.push(done)
    })
  }

  private broadcast(event: string, payload: Record<string, unknown>): void {
    if (!this.channel || !this.connected) {
      return
    }

    this.channel.send({ type: 'broadcast', event, payload })
  }
}
