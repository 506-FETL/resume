import type { CommentAnchor } from '../../../contracts/anchors'
import type {
  CommentDocumentSyncInput,
  CommentThreadInput,
  CommentClient,
} from '../../../contracts/session'
import type { ResumeCommentThread } from '@/modules/review/contracts/threads'
import { accountIdentity } from '@/modules/identity/store/account'
import { requestComment } from './transport/transport'
import type {
  AnonymousCommentCredential,
  CommentAccessContext,
  CommentApiSuccess,
  CommentBootstrapResult,
  CommentDocumentSyncResult,
  CommentMutationResult,
} from '../../../contracts/protocol'
import {
  accessChangedVersion,
  getAccessIdentityKey,
} from '../../../domain/access'
import { CommentError } from '../../../contracts/errors'

export class ResumeCommentClient implements CommentClient {
  private access: CommentAccessContext
  private resolvedOwnerScopeId: string | null = null

  private readonly refreshAccess?: () => Promise<CommentAccessContext>

  constructor(
    access: CommentAccessContext,
    refreshAccess?: () => Promise<CommentAccessContext>,
  ) {
    this.refreshAccess = refreshAccess
    this.access = access
  }

  getAccessContext() {
    return this.access
  }

  setAccessContext(access: CommentAccessContext) {
    if (
      this.access.kind === 'owner' &&
      access.kind === 'owner' &&
      getAccessIdentityKey(this.access) === getAccessIdentityKey(access)
    )
      return

    this.resolvedOwnerScopeId = null
    this.access =
      this.access.kind === 'share' &&
      access.kind === 'share' &&
      this.access.shareId === access.shareId &&
      access.anonymous === undefined
        ? { ...access, anonymous: this.access.anonymous }
        : access
  }

  setAnonymousCredential(credential: AnonymousCommentCredential | null) {
    if (this.access.kind !== 'share') return

    this.access = { ...this.access, anonymous: credential }
  }

  getAuthenticatedUserId() {
    return accountIdentity.getState().userId
  }

  async bootstrapScope(): Promise<CommentApiSuccess<CommentBootstrapResult>> {
    const access = this.access

    const response =
      await this.request<CommentBootstrapResult>('bootstrap_scope')

    const { data } = response

    if (
      !data?.scope?.id ||
      !data.scopeRealtime?.topic ||
      !Array.isArray(data.threads)
    )
      throw new CommentError('unexpected', '评论服务返回的数据不完整')

    if (this.access === access && access.kind === 'owner')
      this.resolvedOwnerScopeId = data.scope.id

    return response
  }

  createAnonymousIdentity(anonymousSecret: string) {
    return this.request<{ anonymousId: string }>('create_anonymous_identity', {
      anonymousSecret,
    })
  }

  syncWorkingDocument(input: CommentDocumentSyncInput) {
    return this.request<CommentDocumentSyncResult>('sync_working_document', {
      ...input,
    })
  }

  createThread(input: CommentThreadInput) {
    const { requestId, ...payload } = input

    return this.mutate('create_thread', payload, requestId)
  }

  createReply(
    thread: Pick<ResumeCommentThread, 'id'>,
    body: string,
    parentCommentId: string,
    requestId: string,
  ) {
    return this.mutate(
      'create_reply',
      {
        threadId: thread.id,
        parentCommentId,
        body,
      },
      requestId,
    )
  }

  editComment(
    thread: Pick<ResumeCommentThread, 'id'>,
    commentId: string,
    body: string,
    expectedUpdatedAt: string,
  ) {
    return this.mutate('edit_comment', {
      threadId: thread.id,
      commentId,
      expectedUpdatedAt,
      body,
    })
  }

  deleteComment(thread: Pick<ResumeCommentThread, 'id'>, commentId: string) {
    return this.mutate('delete_comment', {
      threadId: thread.id,
      commentId,
    })
  }

  deleteThread(thread: Pick<ResumeCommentThread, 'id'>) {
    return this.mutate('delete_thread', {
      threadId: thread.id,
    })
  }

  resolveThread(thread: Pick<ResumeCommentThread, 'id'>) {
    return this.mutate('resolve_thread', {
      threadId: thread.id,
    })
  }

  reopenThread(thread: Pick<ResumeCommentThread, 'id'>) {
    return this.mutate('reopen_thread', {
      threadId: thread.id,
    })
  }

  relinkAnchor(
    thread: Pick<ResumeCommentThread, 'id' | 'revision'>,
    anchor: CommentAnchor,
    documentHash: string,
  ) {
    return this.mutate('relink_anchor', {
      threadId: thread.id,
      expectedRevision: thread.revision,
      anchor,
      documentHash,
    })
  }

  markRead(eventSeq: number) {
    return this.request<Record<string, unknown>>('mark_read', { eventSeq })
  }

  markThreadRead(threadId: string, eventSeq: number) {
    return this.request<Record<string, unknown>>('mark_thread_read', {
      threadId,
      eventSeq,
    })
  }

  private async mutate(
    op: string,
    input: Record<string, unknown>,
    requestId: string = crypto.randomUUID(),
  ) {
    const result = await this.request<CommentMutationResult>(op, {
      ...input,
      requestId,
    })

    if (result.data?.thread === undefined)
      throw new CommentError('unexpected', '未能确认评论更新，请重试')

    return result
  }

  private async request<T>(
    op: string,
    input: Record<string, unknown> = {},
  ): Promise<CommentApiSuccess<T>> {
    const access = this.access

    if (
      access.kind === 'share' &&
      access.expiresAt &&
      Date.parse(access.expiresAt) <= Date.now() &&
      this.refreshAccess
    ) {
      const next = await this.refreshAccess()

      if (accessChangedVersion(access, next))
        throw new CommentError(
          'stale_release',
          '分享版本已更新，请重新确认评论内容',
        )

      this.setAccessContext(next)
    }

    // 快速保存会冻结原评论范围，重新加载时需要按简历定位当前工作版本。
    const scopeId = op === 'bootstrap_scope' ? null : this.resolvedOwnerScopeId

    return requestComment<T>(this.access, scopeId, op, input)
  }
}
