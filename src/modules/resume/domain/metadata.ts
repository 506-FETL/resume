export type ResumeLabels = {
  display_name?: string | null
  description?: string | null
}

export function libraryEdits(original: ResumeLabels, input: ResumeLabels) {
  const changes: ResumeLabels = {}

  for (const field of ['display_name', 'description'] as const) {
    const next = input[field]
    const before = original[field] ?? null

    if (next === undefined || (next ?? '') === (before ?? '').trim()) continue

    changes[field] = next
  }

  return changes
}
