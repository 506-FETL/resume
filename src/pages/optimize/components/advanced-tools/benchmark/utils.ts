import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import { getResumeSections } from '../analysis-rules/resume'
import { keywordPattern } from '@/modules/optimization/domain/checks/job-terms'
import { guides } from './const'

export function suggestGuide(resume: ResumeSchema) {
  const intent = resume.job_intent.jobIntent

  const content = getResumeSections(resume)
    .filter(
      (section) =>
        section.key.endsWith('_experience') ||
        section.key === 'skill_specialty',
    )
    .flatMap((section) => section.lines)
    .join('\n')

  const ranked = guides
    .map((guide) => ({
      guide,
      score: guide.aliases.reduce((count, word) => {
        const pattern = keywordPattern(word)

        return (
          count + (pattern.test(intent) ? 10 : pattern.test(content) ? 1 : 0)
        )
      }, 0),
    }))
    .sort((a, b) => b.score - a.score)

  return ranked[0].guide
}

export function writingSamples(resume: ResumeSchema) {
  return getResumeSections(resume).flatMap((section) => section.samples ?? [])
}
