import {
  CommentApiError,
  readUuid,
  type CommentApiOp,
} from '../../shared/review/resume-comment-schema.ts'
import {
  canReadShareComments,
  type SharePrivacyPolicy,
} from '../../shared/privacy/resume-share-privacy.ts'
import { createShareCommentView } from './private-view.ts'
import type { AdminClient } from '../types.ts'

// 只使用鉴权 RPC 已确认的版本和发布记录。旧凭据不能沿用签发时的可见范围。
export async function loadShareCommentView(
  admin: AdminClient,
  scopeId: string,
  op: CommentApiOp,
  body: Record<string, unknown>,
  policy?: SharePrivacyPolicy,
  document?: unknown,
) {
  if (
    !policy ||
    typeof policy.show_phone !== 'boolean' ||
    typeof policy.show_email !== 'boolean' ||
    !canReadShareComments(policy)
  )
    throw new CommentApiError('share_unavailable', '此分享暂不开放评论', 404)

  if (
    !policy.allow_comments &&
    !['bootstrap_scope', 'mark_read', 'mark_thread_read'].includes(op)
  )
    throw new CommentApiError('comments_disabled', '当前分享已关闭评论', 403)

  if (
    ['create_anonymous_identity', 'mark_read', 'mark_thread_read'].includes(op)
  )
    return null

  const view = createShareCommentView(policy, document)

  if (op === 'create_thread' || op === 'relink_anchor') {
    const anchor = view.publicAnchor(body.anchor)

    if (!anchor)
      throw new CommentApiError(
        'invalid_selection',
        '请选择可见的简历正文',
        400,
      )

    body.anchor = anchor
  }

  if (
    [
      'create_reply',
      'edit_comment',
      'delete_comment',
      'resolve_thread',
      'reopen_thread',
      'relink_anchor',
    ].includes(op)
  ) {
    const { data: thread, error: threadError } = await admin
      .from('resume_comment_threads')
      .select('anchor,anchor_status')
      .eq('id', readUuid(body, 'threadId'))
      .eq('scope_id', scopeId)
      .is('deleted_at', null)
      .maybeSingle()

    if (threadError) throw threadError
    if (
      thread?.anchor_status !== 'anchored' ||
      !view.publicAnchor(thread.anchor)
    )
      throw new CommentApiError('not_found', '此评论不可用', 404)
  }

  return view
}
