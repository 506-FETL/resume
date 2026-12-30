import type { CommentAnchor } from '../../../contracts/anchors'
import type {
  CommentDocumentSyncInput,
  CommentThreadInput,
  CommentClient,
} from '../../../contracts/session'
import type { ResumeCommentThread } from '@/modules/review/contracts/threads'
import { cachedAuthUserId, getCommentAuthToken } from './transport/auth-token'
import {
  normalizeBootstrap,
  normalizeEvents,
  normalizeMutation,
} from './protocol/normalize-responses'
import { normalizeCounts } from './protocol/normalize-scopes'
import { normalizeThreads } from './protocol/normalize-threads'
import { requestComment } from './transport/transport'
import type {
  AnonymousCommentCredential,
  CommentAccessContext,
  CommentApiSuccess,
  CommentBootstrapResult,
  CommentDocumentSyncResult,
} from '../../../contracts/protocol'
import { accessChangedVersion } from '../../../domain/access'
import { CommentError } from '../../../contracts/errors'
import { asNumber } from './protocol/values'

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
    const previousAccess = this.access

    this.access =
      this.access.kind === 'share' &&
      access.kind === 'share' &&
      this.access.shareId === access.shareId &&
      access.anonymous === undefined
        ? { ...access, anonymous: this.access.anonymous }
        : access

    if (
      previousAccess.kind !== 'owner' ||
      this.access.kind !== 'owner' ||
      JSON.stringify(previousAccess) !== JSON.stringify(this.access)
    ) {
      this.resolvedOwnerScopeId = null
    }
  }

  setAnonymousCredential(credential: AnonymousCommentCredential | null) {
    if (this.access.kind !== 'share') return

    this.access = { ...this.access, anonymous: credential }
  }

  async hasAuthenticatedSession() {
    return Boolean(await getCommentAuthToken())
  }

  async getAuthenticatedUserId() {
    await getCommentAuthToken()

    return cachedAuthUserId ?? null
  }

  async bootstrapScope(): Promise<CommentApiSuccess<CommentBootstrapResult>> {
    const access = this.access
    const response = await this.request<unknown>('bootstrap_scope')

    const data = normalizeBootstrap(response.data)

    if (this.access === access && access.kind === 'owner')
      this.resolvedOwnerScopeId = data.scope.id

    return { ...response, data }
  }

  createAnonymousIdentity(
    anonymousSecret: string,
    requestId = crypto.randomUUID(),
  ) {
    return this.request<{ anonymousId: string }>('create_anonymous_identity', {
      anonymousSecret,
      requestId,
    })
  }

  syncWorkingDocument(input: CommentDocumentSyncInput) {
    return this.writeRaw<Record<string, unknown>>(
      'sync_working_document',
      input,
    ).then((response) => ({
      ...response,
      data: {
        versionId: asNumber(response.data.versionId),
        documentRevision: asNumber(response.data.documentRevision),
        documentHash: String(response.data.documentHash ?? ''),
        threads: normalizeThreads(
          response.data.threads,
          response.data.profiles,
        ),
        counts: normalizeCounts(response.data.counts),
        event: normalizeEvents([response.data.event])[0]!,
      } satisfies CommentDocumentSyncResult,
    }))
  }

  createThread(input: CommentThreadInput) {
    const { requestId, ...payload } = input

    return this.mutate('create_thread', payload, requestId)
  }

  createReply(
    thread: Pick<ResumeCommentThread, 'id' | 'revision'>,
    body: string,
    parentCommentId: string,
    requestId: string,
  ) {
    return this.mutate(
      'create_reply',
      {
        threadId: thread.id,
        parentCommentId,
        expectedRevision: thread.revision,
        body,
      },
      requestId,
    )
  }

  editComment(
    thread: Pick<ResumeCommentThread, 'id' | 'revision'>,
    commentId: string,
    body: string,
  ) {
    return this.mutate('edit_comment', {
      threadId: thread.id,
      commentId,
      expectedRevision: thread.revision,
      body,
    })
  }

  deleteComment(
    thread: Pick<ResumeCommentThread, 'id' | 'revision'>,
    commentId: string,
  ) {
    return this.mutate('delete_comment', {
      threadId: thread.id,
      commentId,
      expectedRevision: thread.revision,
    })
  }

  deleteThread(thread: Pick<ResumeCommentThread, 'id' | 'revision'>) {
    return this.mutate('delete_thread', {
      threadId: thread.id,
      expectedRevision: thread.revision,
    })
  }

  resolveThread(thread: Pick<ResumeCommentThread, 'id' | 'revision'>) {
    return this.mutate('resolve_thread', {
      threadId: thread.id,
      expectedRevision: thread.revision,
    })
  }

  reopenThread(thread: Pick<ResumeCommentThread, 'id' | 'revision'>) {
    return this.mutate('reopen_thread', {
      threadId: thread.id,
      expectedRevision: thread.revision,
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

  private async mutate<TInput extends Record<string, unknown>>(
    op: string,
    input: TInput,
    requestId: string = crypto.randomUUID(),
  ) {
    const response = await this.writeRaw(op, input, requestId)

    return { ...response, data: normalizeMutation(response.data) }
  }

  private writeRaw<TInput extends Record<string, unknown>>(
    op: string,
    input: TInput,
    requestId: string = crypto.randomUUID(),
  ) {
    return this.request<Record<string, unknown>>(op, {
      ...input,
      requestId,
    })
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

    return requestComment<T>(this.access, this.resolvedOwnerScopeId, op, input)
  }
}
