import type {
  AccessibleCommentScopeSummary,
  CommentScopeSummary,
  CommentThreadCounts,
  CommentThreadReadState,
  CommentVersionReference,
  ResumeComment,
  ResumeCommentEvent,
  ResumeCommentThread,
} from '@/modules/review/contracts/threads.ts'

export interface AnonymousCommentCredential {
  id: string
  secret: string
}

export type CommentAccessContext =
  | {
      kind: 'owner'
      scopeId: string
    }
  | {
      kind: 'owner'
      resumeId: string
    }
  | {
      kind: 'owner'
      versionId: number
    }
  | {
      kind: 'collaborator'
      scopeId: string
      memberLeaseId: string
      sessionId: string
      resumeId: string
      userId: string
      role: 'editor' | 'viewer'
      versionId: number
    }
  | {
      kind: 'share'
      accessToken: string
      expiresAt?: string
      shareId: string
      releaseId: string
      versionId: number
      commentsEnabled: boolean
      anonymous?: AnonymousCommentCredential | null
    }

export interface CommentRealtimeAccess {
  topic: string
}

export interface CommentScopeSnapshot {
  scope: CommentScopeSummary
  version: CommentVersionReference
  counts: CommentThreadCounts
  accessibleScopes: AccessibleCommentScopeSummary[]
  threads: ResumeCommentThread[]
  lastReadEventSeq: number
  threadReadStates: CommentThreadReadState[]
}

export interface CommentBootstrapResult extends CommentScopeSnapshot {
  scopeRealtime: CommentRealtimeAccess
}

// 只投影可展示的评论事实，实时订阅凭据由连接持有。
export function commentScopeSnapshot(
  source: CommentScopeSnapshot,
): CommentScopeSnapshot {
  return {
    scope: source.scope,
    version: source.version,
    counts: source.counts,
    accessibleScopes: source.accessibleScopes,
    threads: source.threads,
    lastReadEventSeq: source.lastReadEventSeq,
    threadReadStates: source.threadReadStates,
  }
}

export interface CommentMutationResult {
  thread: ResumeCommentThread | null
  comment: ResumeComment | null
  removedCommentId: string | null
  counts: CommentThreadCounts
  event: ResumeCommentEvent
  threadId: string | null
  commentId: string | null
  revision: number | null
}

export interface CommentDocumentSyncResult {
  versionId: number
  documentRevision: number
  documentHash: string
  threads: ResumeCommentThread[]
  counts: CommentThreadCounts
  event: ResumeCommentEvent
}

export interface CommentApiSuccess<T> {
  data: T
  eventSeq: number
  requestId: string | null
}
