import type { Repo } from '@automerge/automerge-repo'
import type { CollaborationCallbacks } from '@/modules/resume/contracts/collaboration'
import { SupabaseNetworkAdapter } from './supabase-network-adapter'

interface SessionHandle {
  readonly documentId: string
}

interface CollaborationSessionManagerOptions {
  resumeId: string
  repo: Repo
  getHandle: () => SessionHandle | null
}

export interface CollaborationSessionActivation {
  adapter: SupabaseNetworkAdapter
}

export class CollaborationSessionManager {
  private readonly options: CollaborationSessionManagerOptions
  private adapter: SupabaseNetworkAdapter | null = null
  private currentSessionId: string | null = null
  private callbacks?: CollaborationCallbacks

  constructor(options: CollaborationSessionManagerOptions) {
    this.options = options
  }

  async enable(
    sessionId: string,
    callbacks: CollaborationCallbacks = {},
  ): Promise<CollaborationSessionActivation> {
    const handle = this.options.getHandle()

    if (!handle) {
      throw new Error('Automerge 文档尚未初始化')
    }

    this.callbacks = callbacks

    if (this.adapter?.isReady() && this.currentSessionId === sessionId) {
      this.adapter.setCallbacks(callbacks)
      this.syncHandle(handle)

      return { adapter: this.adapter }
    }

    this.disable()

    const adapter = new SupabaseNetworkAdapter(
      sessionId,
      handle.documentId,
      callbacks,
    )

    this.options.repo.networkSubsystem.addNetworkAdapter(adapter)

    this.adapter = adapter
    this.currentSessionId = sessionId
    this.callbacks = callbacks

    return { adapter }
  }

  disable(expected?: CollaborationCallbacks) {
    if (expected && this.callbacks !== expected) return false
    if (!this.adapter) return true

    try {
      this.adapter.disconnect()
    } catch {
      // 忽略手动断开时的网络错误
    }

    this.options.repo.networkSubsystem.removeNetworkAdapter(this.adapter)
    this.adapter = null
    this.currentSessionId = null
    this.callbacks = undefined

    return true
  }

  syncHandle(handle: SessionHandle) {
    this.adapter?.setLocalDocumentId(handle.documentId)
  }

  getChannelName(): string | null {
    return this.adapter?.getChannelName() ?? null
  }

  getSessionId(): string | null {
    return this.currentSessionId
  }
}
