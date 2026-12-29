import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type { WritingSample } from '../analysis-rules/resume'
import { VARIANT_FIELD_MAPPINGS } from '@/modules/resume/contracts/schema/variant/fields'
import { resumeHtmlToText } from '@/lib/html/resume-text'
import {
  jobTerms,
  keywordPattern,
} from '@/modules/optimization/domain/checks/job-terms'
import get from 'es-toolkit/compat/get'
import { normalizeMultilineText } from '../analysis-rules/text'
import { writingSamples } from './utils'

export function experienceFields(resume: ResumeSchema) {
  return writingSamples(resume)
    .flatMap((sample) => {
      const section = sample.key.slice(0, sample.key.indexOf(':'))
      const entryId = sample.key.slice(sample.key.indexOf(':') + 1)

      if (
        section !== 'edu_background' &&
        section !== 'work_experience' &&
        section !== 'internship_experience' &&
        section !== 'campus_experience' &&
        section !== 'project_experience'
      )
        return []

      const field =
        section === 'edu_background'
          ? 'eduInfo'
          : VARIANT_FIELD_MAPPINGS[section].snapshotField

      const entries = resume[section].items

      const index = entries.findIndex(
        (item) => item.entryId === entryId && !item.hidden,
      )

      if (index === -1) return []

      const html = get(entries[index], field)

      if (typeof html !== 'string') return []

      return [
        {
          ...sample,
          section: section as keyof ResumeSchema,
          entryId,
          html,
          path: section + '.items.' + index + '.' + field,
        },
      ]
    })
    .sort(
      (a, b) =>
        Number(a.section === 'edu_background') -
        Number(b.section === 'edu_background'),
    )
}

export type Experience = ReturnType<typeof experienceFields>[number]

export function matchExperiences<T extends WritingSample>(
  samples: T[],
  description: string,
) {
  const terms = jobTerms(description).map((term) => ({
    term,
    pattern: keywordPattern(term),
  }))

  const ranked = samples
    .map((sample) => ({
      sample,
      hits: terms.filter((t) => t.pattern.test(sample.text)),
    }))
    .sort((a, b) => b.hits.length - a.hits.length)

  return { ranked, hasTerms: terms.length > 0 }
}

// 只在同一列表或同级段落内移动完整节点，保留原来的链接、强调和列表结构。
export function prioritizeLine(html: string, terms: string[]) {
  if (!terms.length) return

  const doc = new DOMParser().parseFromString(html, 'text/html')

  const parent =
    doc.body.children.length === 1 &&
    doc.body.firstElementChild?.matches('ul,ol')
      ? doc.body.firstElementChild
      : doc.body

  const nodes = Array.from(parent.children)

  if (
    nodes.length < 2 ||
    !nodes.every((el) => el.matches(parent === doc.body ? 'p' : 'li')) ||
    Array.from(parent.childNodes).some(
      (n) => n.nodeType === 3 && n.textContent?.trim(),
    )
  )
    return

  const remaining = terms
    .map(keywordPattern)
    .filter((pattern) => !pattern.test(nodes[0].textContent ?? ''))

  const scores = nodes.map(
    (n) =>
      remaining.filter((pattern) => pattern.test(n.textContent ?? '')).length,
  )

  const highest = Math.max(...scores.slice(1))

  if (!highest) return

  const best = scores.indexOf(highest, 1)

  const node = nodes[best]
  const text = normalizeMultilineText(resumeHtmlToText(node.outerHTML))

  if (!text || text.includes('\n')) return

  parent.prepend(node)

  return { html: doc.body.innerHTML, line: best, text }
}
