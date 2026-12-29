import type {
  CollaborationCallbacks,
  CollaborationPeer,
} from '@/modules/resume/contracts/collaboration'

// 激活租约和读取参与者只需要连接能力，不依赖文档的正文、存储或编辑接口。
export interface SessionConnection {
  enableCollaboration(
    sessionId: string,
    callbacks: CollaborationCallbacks,
  ): Promise<{
    activationId: number
    adapter: {
      readonly peerId?: string
      readonly richText?: import('./rich-text').RichTextInbox
      whenReady(): Promise<unknown>
      isReady(): boolean
      getPeers(): CollaborationPeer[]
    }
  }>
  disableCollaboration(activationId: number): void
  getDocumentUrl(): string | null
}

export interface SessionDocumentPort extends SessionConnection {
  isInitialized(): boolean
  canPersist(): boolean
  disableCollaboration(activationId?: number): void
  getCollaborationSessionId(): string | null
  broadcastCollaborationEvent(
    event: string,
    data: Record<string, unknown>,
  ): Promise<void>
}
