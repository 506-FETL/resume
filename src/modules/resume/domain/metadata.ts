import type {
  ResumeHistoryVersionListItem,
  UpdateResumeHistoryVersionInput,
} from '../contracts/history'

export type ResumeLabels = {
  display_name?: string | null
  description?: string | null
}

export function libraryEdits(original: ResumeLabels, input: ResumeLabels) {
  const expected: ResumeLabels = {}
  const changes: ResumeLabels = {}

  for (const field of ['display_name', 'description'] as const) {
    const next = input[field]
    const before = original[field] ?? null

    if (next === undefined || (next ?? '') === (before ?? '').trim()) continue

    expected[field] = before
    changes[field] = next
  }

  return { expected, changes }
}

export function versionEdits(
  original: ResumeHistoryVersionListItem,
  input: UpdateResumeHistoryVersionInput,
) {
  const changes = Object.fromEntries(
    Object.entries(input).filter(([key, value]) => {
      const previous = original[key as keyof UpdateResumeHistoryVersionInput]

      return (
        value !== undefined &&
        (key === 'tags'
          ? JSON.stringify(previous) !== JSON.stringify(value)
          : (typeof previous === 'string'
              ? previous.trim() || null
              : previous) !== value)
      )
    }),
  )

  const expected = Object.fromEntries(
    Object.keys(changes).map((key) => [
      key,
      key === 'tags' && original.storedTags !== undefined
        ? original.storedTags
        : original[key as keyof UpdateResumeHistoryVersionInput],
    ]),
  )

  return { expected, changes }
}
