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
import type { BootstrapAccessEnvelope } from '../bootstrap/bootstrap-types.ts'

type VerifiedShare = Pick<
  BootstrapAccessEnvelope,
  'shareId' | 'releaseId' | 'scopeId' | 'versionId'
>

// 只使用鉴权 RPC 已确认的版本和发布记录。旧凭据不能沿用签发时的可见范围。
export async function loadShareCommentView(
  admin: AdminClient,
  access: VerifiedShare,
  op: CommentApiOp,
  body: Record<string, unknown>,
) {
  const needsDocument = ![
    'issue_realtime_token',
    'create_anonymous_identity',
    'mark_read',
    'mark_thread_read',
  ].includes(op)

  // 分享设置和可见正文一次取回。已解决的评论不会跟随正文重新定位。
  const fields = 'purpose,show_phone,show_email,allow_comments'

  const query = admin
    .from('resume_shares')
    .select(
      needsDocument
        ? `${fields},
            version:resume_config_versions!resume_shares_version_id_fkey(
              scopes:resume_comment_scopes!resume_comment_scopes_version_id_fkey(anchor_document)
            )`
        : fields,
    )
    .eq('id', access.shareId)
    .eq('current_release_id', access.releaseId)
    .eq('version_id', access.versionId)
    .eq('is_active', true)
    .is('archived_at', null)

  if (needsDocument)
    query
      .eq('version.scopes.id', access.scopeId)
      .is('version.scopes.archived_at', null)

  const { data: policy, error } = await query.maybeSingle<
    SharePrivacyPolicy & {
      version?: { scopes: { anchor_document: unknown }[] }
    }
  >()

  if (error) throw error
  if (
    !policy ||
    typeof policy.show_phone !== 'boolean' ||
    typeof policy.show_email !== 'boolean' ||
    !canReadShareComments(policy)
  )
    throw new CommentApiError('share_unavailable', '此分享暂不开放评论', 404)

  if (
    !policy.allow_comments &&
    ![
      'bootstrap_scope',
      'list_events',
      'list_threads',
      'issue_realtime_token',
      'mark_read',
      'mark_thread_read',
    ].includes(op)
  )
    throw new CommentApiError('comments_disabled', '当前分享已关闭评论', 403)

  if (op === 'issue_realtime_token') return null

  const view = createShareCommentView(
    policy,
    needsDocument ? policy.version?.scopes[0]?.anchor_document : { nodes: [] },
  )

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
      .eq('scope_id', access.scopeId)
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
