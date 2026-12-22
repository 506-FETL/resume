import type { ResumeSection } from './resume'
import { keywordPattern } from '@/modules/optimization/domain/checks/job-terms'

export {
  keywordPattern,
  uniqueTerms,
} from '@/modules/optimization/domain/checks/job-terms'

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
