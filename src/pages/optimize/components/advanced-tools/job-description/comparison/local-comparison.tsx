import { keywordPattern } from '@/modules/optimization/domain/checks/job-terms'

export function HighlightedLine({
  text,
  terms,
}: {
  text: string
  terms: string[]
}) {
  if (!terms.length) return text

  const alternatives = terms
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((term) => keywordPattern(term).source)

  const matches = text.matchAll(new RegExp(alternatives.join('|'), 'gi'))
  let offset = 0
  const parts = []

  for (const match of matches) {
    parts.push(
      text.slice(offset, match.index),
      <mark
        key={match.index}
        className='rounded-sm bg-amber-200/60 px-0.5 text-inherit dark:bg-amber-400/25'
      >
        {match[0]}
      </mark>,
    )

    offset = match.index + match[0].length
  }

  return [...parts, text.slice(offset)]
}
