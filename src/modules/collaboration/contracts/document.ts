import type {
  CollaborationCallbacks,
  CollaborationPeer,
} from '@/modules/resume/contracts/collaboration'

// 加入会话和读取参与者只需要连接能力，不依赖文档的正文、存储或编辑接口。
export interface SessionConnection {
  enableCollaboration(
    sessionId: string,
    callbacks: CollaborationCallbacks,
    session: typeof import('../adapters/automerge/session-manager').CollaborationSessionManager,
  ): Promise<{
    adapter: {
      readonly peerId?: string
      readonly room?: import('./ui').CollaborationRoom
      readonly richText?: import('./rich-text').RichTextInbox
      whenReady(): Promise<unknown>
      isReady(): boolean
      getPeers(): CollaborationPeer[]
    }
  }>
  disableCollaboration(callbacks: CollaborationCallbacks): void
  getDocumentUrl(): string | null
}

export interface SessionDocumentPort extends SessionConnection {
  getHandle(): unknown
  canPersist(): boolean
  disableCollaboration(callbacks?: CollaborationCallbacks): void
  getCollaborationSessionId(): string | null
}
