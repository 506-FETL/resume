import type { DocHandle, Repo } from '@automerge/automerge-repo'
import type { AutomergeResumeDocument } from './schema'
import type { CollaborationCallbacks, CollaborationPeer } from '../shared/types'

type Handle = DocHandle<AutomergeResumeDocument>

interface Connection {
  readonly peerId?: string
  whenReady(): Promise<unknown>
  isReady(): boolean
  getPeers(): CollaborationPeer[]
  broadcastControlMessage(
    type: string,
    data: Record<string, unknown>,
  ): Promise<void>
}

// 文档只保留当前连接，重连、租约与网络适配器由发起协作的一方提供。
export interface DocumentSession {
  enable(
    sessionId: string,
    callbacks: CollaborationCallbacks,
  ): Promise<{ adapter: Connection; activationId: number }>
  disable(expectedActivationId?: number): boolean
  getChannelName(): string | null
  getSessionId(): string | null
  broadcastControlMessage(
    type: string,
    data: Record<string, unknown>,
  ): Promise<void>
  syncHandle(handle: Handle): void
}

export type SessionFactory = new (options: {
  resumeId: string
  repo: Repo
  getHandle: () => Handle | null
}) => DocumentSession
