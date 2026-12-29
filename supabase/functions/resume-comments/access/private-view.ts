import {
  CommentApiError,
  isRecord,
  readCommentAnchor,
} from '../../shared/review/resume-comment-schema.ts'
import { splitCommentGraphemes } from '../../shared/resume-comment-core/projection/text.ts'
import {
  createContactRedactor,
  needsPrivateCommentView,
  type SharePrivacyPolicy,
} from '../../shared/privacy/resume-share-privacy.ts'
import { isUuidValue } from '../threads/validation.ts'
import { commentProfileIds } from '../threads/profiles.ts'

type Row = Record<string, unknown>

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

// 分享只传评论协议所需字段。附件、存储路径、下载凭证和原始事件载荷均不透传。
function pick(row: Row, fields: string[]) {
  return Object.fromEntries(
    fields
      .filter(
        (key) =>
          row[key] === null ||
          ['string', 'boolean', 'number'].includes(typeof row[key]),
      )
      .map((key) => [key, row[key]]),
  )
}

function projectEvent(event: Row, visibleIds: Set<unknown>) {
  // 移除访客失去访问权限的旧线程，同时保留事件游标。
  if (event.thread_id && !visibleIds.has(event.thread_id))
    return {
      ...pick(event, ['event_seq', 'thread_id', 'created_at']),
      type: 'thread_deleted',
    }

  const payload = isRecord(event.sanitized_payload)
    ? event.sanitized_payload
    : {}

  const commentId = event.commentId ?? payload.commentId

  return {
    ...pick(event, [
      'event_seq',
      'thread_id',
      'type',
      'created_at',
      'is_own',
      'clientRequestId',
    ]),
    ...(isUuidValue(commentId) ? { commentId } : {}),
  }
}

function maskLinks(text: string) {
  return text.replace(
    /(?:https?:\/\/|www\.|blob:|data:|\/storage\/v1\/object\/)[^\s<>"，。]+/gi,
    '［链接已隐藏］',
  )
}

export function createShareCommentView(
  policy: SharePrivacyPolicy,
  document: unknown,
) {
  const restricted = needsPrivateCommentView(policy)

  if (!isRecord(document) || !Array.isArray(document.nodes))
    throw new CommentApiError('share_unavailable', '评论暂时不可用', 404)

  const nodes = rows(document.nodes)
  const phoneKey = 'basics/singleton/phone'
  const emailKey = 'basics/singleton/email'

  const redact = createContactRedactor(
    policy,
    {
      phone: nodes.find((node) => node.nodeKey === phoneKey)?.text,
      email: nodes.find((node) => node.nodeKey === emailKey)?.text,
    },
    'XXXXXXX',
  )

  const clean = (text: string) => (restricted ? redact(maskLinks(text)) : text)
  const visible = new Map<string, { text: string; hash: string }>()

  for (const { nodeKey, text, nodeTextHash } of nodes) {
    if (
      typeof nodeKey !== 'string' ||
      typeof text !== 'string' ||
      typeof nodeTextHash !== 'string'
    )
      continue
    if (
      (nodeKey === phoneKey && !policy.show_phone) ||
      (nodeKey === emailKey && !policy.show_email)
    )
      continue
    if (clean(text) !== text || clean(nodeKey) !== nodeKey) continue

    visible.set(nodeKey, { text, hash: nodeTextHash })
  }

  // 片段本身可能只有号码后四位。按服务端版本的原节点、位置和内容核验，绝不单独匹配片段。
  function publicAnchor(value: unknown) {
    if (!isRecord(value) || typeof value.nodeKey !== 'string') return null

    let anchor

    try {
      anchor = readCommentAnchor(value)
    } catch (error) {
      if (error instanceof CommentApiError) return null

      throw error
    }

    const node = visible.get(anchor.nodeKey)

    if (!node || node.hash !== anchor.nodeTextHash) return null

    const quote = splitCommentGraphemes(node.text)
      .slice(anchor.startGraphemeOffset, anchor.endGraphemeOffset)
      .join('')

    if (quote !== anchor.exactQuote || clean(quote) !== quote) return null

    return { ...anchor, prefix: '', suffix: '' }
  }

  function comment(row: Row): Row {
    return {
      ...pick(row, [
        'id',
        'thread_id',
        'parent_id',
        'author_kind',
        'author_user_id',
        'author_anonymous_id',
        'edited_at',
        'deleted_at',
        'created_at',
        'updated_at',
      ]),
      body:
        !row.deleted_at && typeof row.body === 'string'
          ? clean(row.body)
          : null,
    }
  }

  function thread(row: Row) {
    // 正文隐藏或删除后，数据库保留原引用供作者重新定位。
    if (row.anchor_status !== 'anchored') return null

    const anchor = publicAnchor(row.anchor)

    if (!anchor) return null

    return {
      ...pick(row, [
        'scope_id',
        'original_page_index',
        'revision',
        'resolved_by_kind',
        'resolved_by_id',
        'last_activity_at',
        'created_at',
        'updated_at',
      ]),
      id: row.id,
      resolved_at: row.resolved_at,
      anchor_status: 'anchored',
      anchor,
      comments: rows(row.comments).map(comment),
    }
  }

  function scope(row: Row) {
    const doc = isRecord(row.anchor_document) ? row.anchor_document : {}

    return {
      ...pick(row, [
        'id',
        'kind',
        'owner_user_id',
        'resume_id',
        'version_id',
        'history_version_id',
        'share_release_id',
        'document_hash',
        'document_revision',
        'projection_reference_date',
        'next_event_seq',
        'archived_at',
        'last_read_event_seq',
        'updated_at',
      ]),
      anchor_document: {
        nodes: rows(doc.nodes).flatMap(({ nodeKey }) =>
          typeof nodeKey === 'string' && visible.has(nodeKey)
            ? [{ nodeKey }]
            : [],
        ),
      },
    }
  }

  function project(value: unknown) {
    if (!isRecord(value))
      throw new CommentApiError('unexpected', '评论响应无效', 500)

    const result = pick(value, [
      'eventSeq',
      'throughEventSeq',
      'hasMore',
      'lastReadEventSeq',
      'scopeLastReadEventSeq',
      'threadId',
      'commentId',
      'removedCommentId',
      'revision',
      'anonymousId',
    ])

    const threads = rows(value.threads)
      .map(thread)
      .filter((item) => item !== null)

    const single = isRecord(value.thread) ? thread(value.thread) : null
    const shown = single ? [single] : threads
    const ids = new Set(shown.map((item) => item.id))

    const profileIds = commentProfileIds(shown)

    if ('threads' in value) result.threads = threads
    if ('thread' in value) result.thread = single
    if ('comment' in value)
      result.comment =
        single && isRecord(value.comment) ? comment(value.comment) : null
    if ('profiles' in value)
      result.profiles = rows(value.profiles)
        .filter((row) => typeof row.id === 'string' && profileIds.has(row.id))
        .map((row) => ({
          id: row.id,
          full_name:
            typeof row.full_name === 'string' ? clean(row.full_name) : null,
          avatar_url:
            !restricted && typeof row.avatar_url === 'string'
              ? row.avatar_url
              : null,
        }))
    if ('threadReadStates' in value)
      result.threadReadStates = rows(value.threadReadStates)
        .filter((row) => ids.has(row.threadId))
        .map((row) =>
          pick(row, [
            'threadId',
            'latestCommentEventSeq',
            'lastReadEventSeq',
            'unread',
          ]),
        )
    if (isRecord(value.scope)) {
      result.scope = scope(value.scope)
      result.accessibleScopes = rows(value.accessibleScopes).map(scope)

      const resolved = threads.filter((item) => item.resolved_at).length

      result.counts = {
        resolved,
        unresolved: threads.length - resolved,
        detached: 0,
      }
    }
    if (isRecord(value.version)) {
      const version = value.version

      result.version = {
        ...pick(version, [
          'id',
          'version_no',
          'status',
          'content_hash',
          'document_revision',
          'projection_reference_date',
          'shared_link_count',
        ]),
        version_name:
          typeof version.version_name === 'string'
            ? clean(version.version_name)
            : null,
        milestone_name:
          typeof version.milestone_name === 'string'
            ? clean(version.milestone_name)
            : null,
      }
    }
    if (isRecord(value.event)) result.event = projectEvent(value.event, ids)
    if ('events' in value)
      result.events = rows(value.events).map((event) =>
        projectEvent(event, ids),
      )

    return result
  }

  return { project, publicAnchor }
}
