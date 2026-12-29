export function commentProfileIds(threads: Record<string, unknown>[]) {
  const ids = new Set<string>()

  for (const thread of threads) {
    if (
      thread.resolved_by_kind === 'user' &&
      typeof thread.resolved_by_id === 'string'
    )
      ids.add(thread.resolved_by_id)

    if (!Array.isArray(thread.comments)) continue

    for (const comment of thread.comments)
      if (typeof comment.author_user_id === 'string')
        ids.add(comment.author_user_id)
  }

  return ids
}
