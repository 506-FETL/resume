import type { CheckTarget } from '../types'
import type { ModelIssue } from './contract'

export function validCorrection(
  { quote, replacement, category }: ModelIssue,
  fields: CheckTarget[],
) {
  if (
    !quote ||
    !replacement ||
    quote === replacement ||
    quote.trim() !== quote ||
    replacement.trim() !== replacement ||
    quote.length > 40 ||
    replacement.length > 40 ||
    /[\d<>[\]{}]/.test(quote + replacement) ||
    [...(quote + replacement)].some((c) => c.charCodeAt(0) < 32)
  )
    return false

  switch (category) {
    case 'english_spelling':
      return /^[a-z]+$/i.test(quote + replacement)
    case 'technical_term':
      return /^[a-z. +#-]+$/i.test(quote + replacement)
    case 'text_consistency': {
      const normalize = (text: string) =>
        text.toLowerCase().replace(/[.\s]/g, '')

      return (
        /^[a-z. +#-]+$/i.test(quote + replacement) &&
        normalize(quote) === normalize(replacement) &&
        fields.some((field) => field.quote.includes(replacement))
      )
    }

    case 'typo':
      return /^[\u3400-\u9fff]+$/.test(quote + replacement)
  }
}
