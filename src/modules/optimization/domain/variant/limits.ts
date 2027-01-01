export const MIN_JD_CHARS = 30

export const MIN_KEYWORDS = 3

export const MAX_KEYWORDS = 30

export const MIN_CHANGES = 3

export const MAX_CHANGES = 15

export const REWRITE_AFTER_LENGTH_RATIO = 1.5

export function normalizedKeywords(raw: unknown) {
  const words = new Set<string>()

  if (Array.isArray(raw)) {
    for (const value of raw) {
      if (typeof value === 'string' && value.trim()) words.add(value.trim())
      if (words.size === MAX_KEYWORDS) break
    }
  }
  if (words.size < MIN_KEYWORDS)
    throw new Error('JD 关键词太少，请粘贴更完整的 JD')

  return [...words]
}
