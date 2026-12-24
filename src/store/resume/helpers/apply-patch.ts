export function applyPatch(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
) {
  for (const [field, value] of Object.entries(patch)) {
    if (value !== undefined) {
      target[field] = value
    }
  }
}
