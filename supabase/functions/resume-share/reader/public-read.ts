import type { AdminClient, ShareJson, GetResult } from '../types.ts'
import type { createRequestContext } from '../../shared/http/request-context.ts'
import type { readShareRequest } from '../transport/input.ts'
import {
  readCurrentRelease,
  sharePolicyFields,
  ensureShareCommentScope,
  loadReleasedShareSource,
} from '../transport/repository.ts'
import type { SharedVersionRow } from './live-source.ts'
import { loadLiveShareSource } from './live-source.ts'
import {
  derivePasswordGeneration,
  verifyCommentToken,
  signCommentToken,
} from '../../shared/review/resume-comment-auth.ts'
import { sha256, getClientAddress, verifyPassword } from './password.ts'
import { scheduleBackground } from '../../shared/http/background.ts'
import { broadcastCommentInvalidation } from '../../shared/review/resume-comment-events.ts'
import {
  redactShareContacts,
  canReadShareComments,
} from '../../shared/privacy/resume-share-privacy.ts'

export async function readPublicShare({
  req,
  admin,
  commentTokenSecret,
  context,
  json,
  unavailable,
  input,
}: {
  req: Request
  admin: AdminClient
  commentTokenSecret: string
  context: ReturnType<typeof createRequestContext>
  json: ShareJson
  unavailable: () => Response
  input: Awaited<ReturnType<typeof readShareRequest>>
}): Promise<Response> {
  const {
    token,
    password,
    refreshOnly,
    accessToken,
    knownContentRevision,
    operation,
  } = input

  // ============ 匿名读取分支 ============
  if (!token || token.length > 128) return unavailable()

  const { data, error } = await admin
    .from('resume_shares')
    .select(
      `
        id,
        resume_id,
        user_id,
        ${sharePolicyFields},
        config:resume_config!resume_shares_resume_id_fkey(updated_at,current_version_id),
        version:resume_config_versions!resume_shares_version_id_fkey(
          id,
          resume_id,
          user_id,
          status,
          document_revision,
          projection_reference_date
        ),
        current_release:resume_share_releases!resume_shares_current_release_id_fkey(
          id,
          release_no,
          display_name,
          created_at
        )
      `,
    )
    .eq('token', token)
    .maybeSingle()

  if (error) throw error
  if (!data) return unavailable()
  if (!data.is_active || data.archived_at) return unavailable()
  if (data.expires_at && new Date(data.expires_at).getTime() < Date.now())
    return unavailable()

  const currentRelease = readCurrentRelease(data.current_release)

  if (!currentRelease || currentRelease.id !== data.current_release_id)
    return unavailable()

  const version = (
    Array.isArray(data.version) ? data.version[0] : data.version
  ) as SharedVersionRow | null

  if (!version || version.id !== data.version_id) return unavailable()

  const passwordGeneration = await derivePasswordGeneration(
    data.password_hash,
    commentTokenSecret,
  )

  let passwordVerified = false

  if (accessToken && data.password_hash) {
    try {
      const credential = await verifyCommentToken(
        accessToken,
        commentTokenSecret,
      )

      // 仅复用密码验证结果；版本、权限与新评论令牌仍按本次读取重新计算。
      passwordVerified =
        credential.shareId === data.id &&
        credential.passwordGeneration === passwordGeneration
    } catch {
      /* 无效或过期凭据回到常规密码校验。 */
    }
  }
  if (data.password_hash && !passwordVerified) {
    if (!password) return json({ needPassword: true } satisfies GetResult)
    if (password.length > 128)
      return json({
        needPassword: true,
        error: 'wrong_password',
      } satisfies GetResult)

    const clientKey = await sha256(getClientAddress(req))

    const [clientLimit, shareLimit] = await Promise.all([
      admin.rpc('consume_resume_share_password_attempt', {
        p_share_id: data.id,
        p_key_hash: clientKey,
        p_limit: 10,
        p_window_seconds: 900,
        p_block_seconds: 900,
      }),
      admin.rpc('consume_resume_share_password_attempt', {
        p_share_id: data.id,
        p_key_hash: '__share_global__',
        p_limit: 200,
        p_window_seconds: 900,
        p_block_seconds: 900,
      }),
    ])

    if (clientLimit.error || shareLimit.error)
      return json({ error: 'temporarily_unavailable' }, 503)
    if (!clientLimit.data || !shareLimit.data) {
      return json(
        {
          needPassword: true,
          error: 'rate_limited',
        } satisfies GetResult,
        429,
      )
    }

    let ok = false

    try {
      ok = await verifyPassword(password, data.password_hash)
    } catch {
      context.log({
        level: 'error',
        event: 'password_verify_failed',
        operation,
        status: 503,
        errorCode: 'unexpected',
      })

      return json({ error: 'temporarily_unavailable' }, 503)
    }

    if (!ok)
      return json({
        needPassword: true,
        error: 'wrong_password',
      } satisfies GetResult)

    const { error: clearError } = await admin.rpc(
      'clear_resume_share_password_attempts',
      {
        p_share_id: data.id,
        p_key_hash: clientKey,
      },
    )

    if (clearError) {
      context.log({
        level: 'warn',
        event: 'password_attempt_cleanup_failed',
        operation,
        status: 200,
        errorCode: 'database_unexpected',
        sqlState: clearError.code,
      })
    }
  }

  // 校验通过后原子记录访问；统计失败不阻断简历查看。
  if (!refreshOnly) {
    scheduleBackground(
      (async () => {
        const { error: viewError } = await admin.rpc(
          'record_resume_share_view',
          { p_share_id: data.id },
        )

        if (viewError) {
          context.log({
            level: 'warn',
            event: 'view_counter_failed',
            operation,
            status: 200,
            errorCode: 'database_unexpected',
            sqlState: viewError.code,
          })
        }
      })(),
      'view_counter_failed',
    )
  }

  const sourceKind = data.source_kind === 'current' ? 'current' : 'history'

  const current = sourceKind === 'current'
  const config = Array.isArray(data.config) ? data.config[0] : data.config

  if (
    current &&
    (!config ||
      config.current_version_id !== version.id ||
      version.status !== 'active')
  )
    return unavailable()

  // 仅切换排版和模板也会更新配置，但未必改变评论正文修订。
  const revision = () =>
    [
      version.id,
      version.document_revision,
      data.settings_revision,
      currentRelease.id,
      current ? config.updated_at : '',
    ].join(':')

  const notModified = knownContentRevision === revision()
  const commentsVisible = canReadShareComments(data)

  const commentScope = commentsVisible
    ? await ensureShareCommentScope(admin, version)
    : null

  const source = notModified
    ? null
    : sourceKind === 'current'
      ? await loadLiveShareSource({
          admin,
          version,
          commentScope,
          resumeId: data.resume_id,
          ownerUserId: data.user_id,
          onSync: (scopeId, versionId, eventSeq) => {
            scheduleBackground(
              broadcastCommentInvalidation({
                admin,
                scopeId,
                versionId,
                secret:
                  Deno.env.get('RESUME_COMMENT_REALTIME_SECRET') ??
                  commentTokenSecret,
                eventSeq,
                type: 'document_synced',
              }),
              'live_share_comment_notification_failed',
            )
          },
        })
      : await loadReleasedShareSource(admin, currentRelease, version)

  if (!notModified && !source)
    return json({ error: 'temporarily_unavailable' }, 503)

  const { displayName, ...snapshot } = source
    ? redactShareContacts(
        { ...source.snapshot, displayName: source.displayName },
        data,
      )
    : { displayName: null }

  const commentPrivacy = [data.show_phone, data.show_email].join(':')
  const issuedAt = Math.floor(Date.now() / 1_000)
  const expiresAtSeconds = issuedAt + 15 * 60

  const credential = {
    version: 1,
    issuedAt,
    expiresAt: expiresAtSeconds,
    shareId: data.id,
    passwordGeneration,
  } as const

  const commentAccessToken = commentScope
    ? await signCommentToken(
        {
          ...credential,
          kind: 'share',
          versionId: version.id,
          releaseId: currentRelease.id,
          scopeId: commentScope.id,
        },
        commentTokenSecret,
      )
    : undefined

  // 当前链接解析已保存配置；历史链接保留发布快照。相同内容不重复传输大对象。
  return json({
    source_kind: sourceKind,
    content_revision: revision(),
    not_modified: notModified,
    snapshot: source ? snapshot : undefined,
    display_name: source ? displayName : undefined,
    template_manifest: source?.templateManifest,
    share_id: data.id,
    release_id: currentRelease.id,
    release_no: currentRelease.release_no,
    version_id: version.id,
    document_revision: version.document_revision,
    allow_comments: commentsVisible && data.allow_comments,
    projection_reference_date:
      commentScope?.projectionReferenceDate ??
      version.projection_reference_date,
    comment_scope_id: commentScope?.id,
    comment_privacy: commentPrivacy,
    comment_access_token: commentAccessToken,
    comment_access_expires_at: new Date(expiresAtSeconds * 1_000).toISOString(),
  } satisfies GetResult)
}
