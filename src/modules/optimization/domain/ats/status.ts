import type { Finding } from '../../contracts/ats.ts'

export function isAtsFindingPending(finding: Finding): boolean {
  const suggestions = finding?.fix?.suggestions

  return (
    !Array.isArray(suggestions) ||
    suggestions.length === 0 ||
    suggestions.some((suggestion) => suggestion?.fixed !== true)
  )
}
