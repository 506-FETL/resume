import type { ResumeSection } from './resume'
import escapeRegExp from 'lodash/escapeRegExp'

export function keywordPattern(term: string) {
  const start = /^[a-z0-9]/i.test(term) ? '(?<![a-z0-9])' : ''
  const end = /[a-z0-9+#]$/i.test(term) ? '(?![a-z0-9+#])' : ''

  return new RegExp(start + escapeRegExp(term) + end, 'i')
}

export function findEvidence(sections: ResumeSection[], term: string) {
  const pattern = keywordPattern(term)

  return sections.flatMap((section) => {
    if (section.key === 'basics') return []

    return section.lines
      .flatMap((line) => line.split('\n'))
      .flatMap((line, position) =>
        pattern.test(line)
          ? [
              {
                key: section.key + position,
                label: section.label,
                text: line.trim().replace(/^(- |\d+\. )/, ''),
              },
            ]
          : [],
      )
  })
}

export function uniqueTerms(terms: string[]) {
  const seen = new Set<string>()

  return terms.filter((term) => {
    const key = term.toLowerCase()

    if (!term || seen.has(key)) return false

    seen.add(key)

    return true
  })
}
