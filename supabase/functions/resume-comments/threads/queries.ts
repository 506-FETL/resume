import type { AdminClient } from '../types.ts'

export async function loadThreads(
  admin: AdminClient,
  scopeId: string,
  threadIds?: string[],
) {
  if (threadIds?.length === 0) return { threads: [], profiles: [] }

  let query = admin
    .from('resume_comment_threads')
    .select(
      `
      id,
      scope_id,
      anchor,
      anchor_status,
      original_page_index,
      revision,
      resolved_at,
      resolved_by_kind,
      resolved_by_id,
      last_activity_at,
      created_at,
      updated_at,
      comments:resume_comments(
        id,
        thread_id,
        parent_id,
        author_kind,
        author_user_id,
        author_anonymous_id,
        body,
        edited_at,
        deleted_at,
        created_at,
        updated_at
      )
    `,
    )
    .eq('scope_id', scopeId)
    .is('deleted_at', null)

  if (threadIds) query = query.in('id', threadIds)

  const { data, error } = await query.order('last_activity_at', {
    ascending: false,
  })

  if (error) {
    throw error
  }

  const threads = data ?? []

  const userIds = Array.from(
    new Set(
      threads.flatMap((thread) => {
        const comments = Array.isArray(thread.comments) ? thread.comments : []

        return comments.flatMap((comment) =>
          comment.author_user_id ? [comment.author_user_id] : [],
        )
      }),
    ),
  )

  const profiles =
    userIds.length > 0
      ? await admin
          .from('profiles')
          .select('id,full_name,avatar_url')
          .in('id', userIds)
      : { data: [], error: null }

  if (profiles.error) {
    throw profiles.error
  }

  return { threads, profiles: profiles.data ?? [] }
}

export async function loadThreadCounts(admin: AdminClient, scopeId: string) {
  const { data, error } = await admin.rpc('get_resume_comment_thread_counts', {
    p_scope_id: scopeId,
  })

  if (error) throw error

  return data as { unresolved: number; resolved: number; detached: number }
}
