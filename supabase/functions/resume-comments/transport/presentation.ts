import { isRecord } from '../../shared/review/resume-comment-schema.ts'
import type { BootstrapPayload } from '../bootstrap/bootstrap-types.ts'

type Row = Record<string, unknown>

function threadsFor(rows: Row[], profiles: Row[] = []) {
  const users = new Map(profiles.map((profile) => [profile.id, profile]))

  function author(kind: unknown, id: unknown) {
    if (kind === 'user' && id) {
      const profile = users.get(id)

      return {
        kind,
        userId: id,
        displayName: profile?.full_name ?? '用户',
        avatarUrl: profile?.avatar_url ?? null,
      }
    }
    if (kind === 'anonymous' && id)
      return { kind, anonymousId: id, displayName: '匿名用户', avatarSeed: id }

    return { kind: 'deleted', displayName: '已删除用户' }
  }

  return rows.map((row) => ({
    id: row.id,
    scopeId: row.scope_id,
    anchor: row.anchor,
    anchorStatus: row.anchor_status,
    originalPageIndex: row.original_page_index ?? null,
    revision: row.revision,
    resolvedAt: row.resolved_at ?? null,
    resolvedBy: row.resolved_at
      ? author(row.resolved_by_kind, row.resolved_by_id)
      : null,
    lastActivityAt: row.last_activity_at,
    deletedAt: null,
    comments: (row.comments as Row[])
      .map((comment) => ({
        id: comment.id,
        threadId: comment.thread_id,
        parentId: comment.parent_id ?? null,
        author: author(
          comment.deleted_at ? null : comment.author_kind,
          comment.author_user_id ?? comment.author_anonymous_id,
        ),
        body: comment.deleted_at ? '' : comment.body,
        editedAt: comment.edited_at ?? null,
        deletedAt: comment.deleted_at ?? null,
        createdAt: comment.created_at as string,
        updatedAt: comment.updated_at,
      }))
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
  }))
}

// 只输出页面用到的列。共享视图先脱敏，再和作者视图共用这份映射。
export function presentBootstrap(
  payload: unknown,
  scopeRealtime: { topic: string },
) {
  const {
    scope,
    version,
    threads,
    profiles,
    lastReadEventSeq,
    threadReadStates,
  } = payload as BootstrapPayload

  return {
    scope: {
      id: scope.id,
      kind: 'version',
      resumeId: scope.resume_id,
      ownerUserId: scope.owner_user_id,
      versionId: scope.version_id,
      documentHash: scope.document_hash,
      documentRevision: scope.document_revision,
      nodeOrder: scope.anchor_document.nodes.map((node) => node.nodeKey),
      projectionReferenceDate: scope.projection_reference_date,
      nextEventSeq: scope.next_event_seq,
    },
    version: {
      versionId: version.id,
      versionNo: version.version_no,
      versionName: version.version_name ?? version.milestone_name ?? null,
      status: version.status,
      documentHash: version.content_hash ?? '',
      documentRevision: version.document_revision,
      projectionReferenceDate: version.projection_reference_date,
      sharedLinkCount: version.shared_link_count,
    },
    threads: threadsFor(threads as Row[], profiles as Row[]),
    lastReadEventSeq,
    threadReadStates,
    scopeRealtime,
  }
}

export function presentMutation(payload: unknown) {
  if (!isRecord(payload) || !('thread' in payload)) return payload

  return {
    thread: payload.thread
      ? threadsFor([payload.thread as Row], payload.profiles as Row[])[0]
      : null,
  }
}
